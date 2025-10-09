import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  jest,
} from "@jest/globals";
import * as azure from "@pulumi/azure-native";
import * as pulumi from "@pulumi/pulumi";
import {
  createAksCluster,
  lookupSharedAksClusterSync,
} from "../core/azure.infra.js";

// Mock the modules
jest.mock("@pulumi/azure-native");
jest.mock("@pulumi/pulumi");

// Type the mocked modules as any to avoid TypeScript issues
const mockAzure = azure as any;
const mockPulumi = pulumi as any;

describe("Azure Infrastructure Module", () => {
  let mockConfig: any;

  beforeEach(() => {
    // Reset all mocks
    jest.clearAllMocks();

    // Mock config
    mockConfig = {
      get: jest.fn(),
      require: jest.fn(),
    };

    // Setup Pulumi mocks
    mockPulumi.Config = jest.fn().mockImplementation(() => mockConfig);
    mockPulumi.output = jest.fn().mockImplementation((value: any) => ({
      apply: (fn?: (val: any) => any) => (fn ? fn(value) : value),
    }));
    mockPulumi.log = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    };

    // Mock Azure resources with simple objects
    const mockResourceGroup = {
      name: { apply: (fn: any) => fn("test-cluster-rg") },
      location: { apply: (fn: any) => fn("East US") },
    };

    const mockCluster = {
      name: { apply: (fn: any) => fn("test-cluster-aks") },
      id: {
        apply: (fn: any) =>
          fn(
            "/subscriptions/test/resourceGroups/test-rg/providers/Microsoft.ContainerService/managedClusters/test-cluster",
          ),
      },
      location: { apply: (fn: any) => fn("East US") },
    };

    const mockCredentials = {
      apply: (fn: any) =>
        fn({
          kubeconfigs: [
            {
              name: "clusterUser_test-rg_test-cluster",
              value: Buffer.from("mock-kubeconfig-content").toString("base64"),
            },
          ],
        }),
    };

    const mockClusterLookup = {
      apply: (fn: any) =>
        fn({
          id: "/subscriptions/test/resourceGroups/test-rg/providers/Microsoft.ContainerService/managedClusters/test-cluster",
          name: "test-cluster",
          location: "East US",
        }),
    };

    // Setup Azure mocks
    mockAzure.resources = {
      ResourceGroup: jest.fn().mockReturnValue(mockResourceGroup),
    };

    mockAzure.containerservice = {
      ManagedCluster: jest.fn().mockReturnValue(mockCluster),
      ResourceIdentityType: {
        SystemAssigned: "SystemAssigned",
      },
      listManagedClusterUserCredentialsOutput: jest
        .fn()
        .mockReturnValue(mockCredentials),
      getManagedClusterOutput: jest.fn().mockReturnValue(mockClusterLookup),
    };
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("createAksCluster", () => {
    it("should create AKS cluster with development configuration", () => {
      const clusterName = "test-dev-cluster";
      const stack = "dev";

      mockConfig.get.mockReturnValue("test-resource-group");

      const result = createAksCluster(clusterName, stack);

      // Verify resource group creation
      expect(mockAzure.resources.ResourceGroup).toHaveBeenCalledWith(
        `${clusterName}-rg`,
        expect.objectContaining({
          resourceGroupName: "test-resource-group",
          location: "East US",
        }),
      );

      // Verify AKS cluster creation with dev config
      expect(mockAzure.containerservice.ManagedCluster).toHaveBeenCalledWith(
        `${clusterName}-aks`,
        expect.objectContaining({
          dnsPrefix: clusterName,
          agentPoolProfiles: expect.arrayContaining([
            expect.objectContaining({
              name: "nodepool1",
              count: 2, // Dev config
              vmSize: "Standard_B2s", // Dev config
              mode: "System",
              enableAutoScaling: true,
              minCount: 1, // Dev config
              maxCount: 3, // Dev config
            }),
          ]),
          identity: {
            type: "SystemAssigned",
          },
          networkProfile: {
            networkPlugin: "kubenet",
            loadBalancerSku: "standard",
          },
        }),
      );

      // Verify return structure
      expect(result).toHaveProperty("kubeconfig");
      expect(result).toHaveProperty("clusterName");
      expect(result).toHaveProperty("resourceGroupName");
      expect(result).toHaveProperty("location");
      expect(result).toHaveProperty("cluster");
    });

    it("should create AKS cluster with production configuration", () => {
      const clusterName = "test-prod-cluster";
      const stack = "prod";

      mockConfig.get.mockReturnValue("prod-resource-group");

      const result = createAksCluster(clusterName, stack);

      // Verify AKS cluster creation with prod config
      expect(mockAzure.containerservice.ManagedCluster).toHaveBeenCalledWith(
        `${clusterName}-aks`,
        expect.objectContaining({
          agentPoolProfiles: expect.arrayContaining([
            expect.objectContaining({
              count: 3, // Prod config
              vmSize: "Standard_D2s_v3", // Prod config
              minCount: 2, // Prod config
              maxCount: 5, // Prod config
            }),
          ]),
        }),
      );

      expect(result).toBeDefined();
    });

    it("should use default resource group name when not configured", () => {
      const clusterName = "test-cluster";
      const stack = "dev";

      mockConfig.get.mockReturnValue(undefined);

      createAksCluster(clusterName, stack);

      expect(mockAzure.resources.ResourceGroup).toHaveBeenCalledWith(
        `${clusterName}-rg`,
        expect.objectContaining({
          resourceGroupName: `${clusterName}-rg`,
        }),
      );
    });

    it("should log cluster creation information", () => {
      const clusterName = "test-cluster";
      const stack = "dev";

      createAksCluster(clusterName, stack);

      expect(mockPulumi.log.info).toHaveBeenCalledWith(
        `Creating AKS cluster: ${clusterName} in East US`,
      );
    });

    it("should handle different stack configurations", () => {
      const testCases = [
        { stack: "dev", expectedNodeCount: 2, expectedVmSize: "Standard_B2s" },
        {
          stack: "prod",
          expectedNodeCount: 3,
          expectedVmSize: "Standard_D2s_v3",
        },
        {
          stack: "staging",
          expectedNodeCount: 2,
          expectedVmSize: "Standard_B2s",
        },
      ];

      testCases.forEach(({ stack, expectedNodeCount, expectedVmSize }) => {
        jest.clearAllMocks();
        mockConfig.get.mockReturnValue("test-rg");

        // Reset mock implementations
        const mockResourceGroup = {
          name: { apply: (fn: any) => fn("test-cluster-rg") },
          location: { apply: (fn: any) => fn("East US") },
        };
        const mockCluster = {
          name: { apply: (fn: any) => fn("test-cluster-aks") },
        };
        mockAzure.resources.ResourceGroup = jest
          .fn()
          .mockReturnValue(mockResourceGroup);
        mockAzure.containerservice.ManagedCluster = jest
          .fn()
          .mockReturnValue(mockCluster);

        createAksCluster("test-cluster", stack);

        expect(mockAzure.containerservice.ManagedCluster).toHaveBeenCalledWith(
          "test-cluster-aks",
          expect.objectContaining({
            agentPoolProfiles: expect.arrayContaining([
              expect.objectContaining({
                count: expectedNodeCount,
                vmSize: expectedVmSize,
              }),
            ]),
          }),
        );
      });
    });

    it("should handle missing kubeconfig gracefully", () => {
      const clusterName = "test-cluster";
      const stack = "dev";

      // Mock credentials without kubeconfigs
      const emptyCredentials = {
        apply: (fn: any) => fn({ kubeconfigs: [] }),
      };

      mockAzure.containerservice.listManagedClusterUserCredentialsOutput = jest
        .fn()
        .mockReturnValue(emptyCredentials);

      const result = createAksCluster(clusterName, stack);

      expect(result.kubeconfig).toBeDefined();
    });
  });

  describe("Error Handling", () => {
    it("should handle resource group creation errors", () => {
      mockAzure.resources.ResourceGroup = jest.fn().mockImplementation(() => {
        throw new Error("Resource group creation failed");
      });

      expect(() => createAksCluster("test-cluster", "dev")).toThrow(
        "Resource group creation failed",
      );
    });

    it("should handle cluster creation errors", () => {
      mockAzure.containerservice.ManagedCluster = jest
        .fn()
        .mockImplementation(() => {
          throw new Error("Cluster creation failed");
        });

      expect(() => createAksCluster("test-cluster", "dev")).toThrow(
        "Cluster creation failed",
      );
    });

    it("should handle kubeconfig fetch errors", () => {
      mockAzure.containerservice.listManagedClusterUserCredentialsOutput = jest
        .fn()
        .mockImplementation(() => {
          throw new Error("Failed to fetch credentials");
        });

      expect(() => createAksCluster("test-cluster", "dev")).toThrow(
        "Failed to fetch credentials",
      );
    });

    it("should handle cluster lookup errors", () => {
      mockConfig.require.mockReturnValue("test-rg");
      mockAzure.containerservice.getManagedClusterOutput = jest
        .fn()
        .mockImplementation(() => {
          throw new Error("Cluster lookup failed");
        });

      expect(() => lookupSharedAksClusterSync("test-cluster")).toThrow(
        "Cluster lookup failed",
      );
    });
  });

  describe("Configuration Validation", () => {
    it("should handle undefined kubernetes version", () => {
      createAksCluster("test-cluster", "dev");

      expect(mockAzure.containerservice.ManagedCluster).toHaveBeenCalledWith(
        "test-cluster-aks",
        expect.objectContaining({
          kubernetesVersion: undefined,
        }),
      );
    });

    it("should configure system-assigned managed identity", () => {
      createAksCluster("secure-cluster", "prod");

      expect(mockAzure.containerservice.ManagedCluster).toHaveBeenCalledWith(
        "secure-cluster-aks",
        expect.objectContaining({
          identity: {
            type: "SystemAssigned",
          },
        }),
      );
    });

    it("should configure proper network settings", () => {
      createAksCluster("test-cluster", "dev");

      expect(mockAzure.containerservice.ManagedCluster).toHaveBeenCalledWith(
        "test-cluster-aks",
        expect.objectContaining({
          networkProfile: {
            networkPlugin: "kubenet",
            loadBalancerSku: "standard",
          },
        }),
      );
    });
  });

  describe("Resource Naming", () => {
    it("should apply consistent resource naming conventions", () => {
      const clusterName = "my-test-cluster";
      const stack = "dev";

      createAksCluster(clusterName, stack);

      // Verify consistent naming
      expect(mockAzure.resources.ResourceGroup).toHaveBeenCalledWith(
        `${clusterName}-rg`,
        expect.any(Object),
      );

      expect(mockAzure.containerservice.ManagedCluster).toHaveBeenCalledWith(
        `${clusterName}-aks`,
        expect.objectContaining({
          dnsPrefix: clusterName,
        }),
      );
    });
  });
});
