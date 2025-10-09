import { describe, it, expect, beforeEach } from "@jest/globals";

// Azure configuration validation utilities for testing
interface AzureConfigValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

interface AksConfigValidation {
  location: boolean;
  nodeSize: boolean;
  nodeCount: boolean;
  resourceGroupName: boolean;
  subscriptionId: boolean;
}

class AzureConfigValidator {
  private validLocations = [
    "East US",
    "West US",
    "East US 2",
    "West US 2",
    "Central US",
    "North Central US",
    "South Central US",
    "West Central US",
    "Canada Central",
    "Canada East",
    "Brazil South",
    "North Europe",
    "West Europe",
    "UK South",
    "UK West",
    "France Central",
    "Germany West Central",
    "Switzerland North",
    "Norway East",
    "UAE North",
    "South Africa North",
    "Australia East",
    "Australia Southeast",
    "Southeast Asia",
    "East Asia",
    "Japan East",
    "Japan West",
    "Korea Central",
    "India Central",
  ];

  private validVmSizes = [
    "Standard_B1s",
    "Standard_B1ms",
    "Standard_B2s",
    "Standard_B2ms",
    "Standard_B4ms",
    "Standard_B8ms",
    "Standard_D1_v2",
    "Standard_D2_v2",
    "Standard_D2s_v3",
    "Standard_D4s_v3",
    "Standard_D8s_v3",
    "Standard_D16s_v3",
    "Standard_DS1_v2",
    "Standard_DS2_v2",
    "Standard_DS3_v2",
    "Standard_DS4_v2",
    "Standard_F1",
    "Standard_F2",
    "Standard_F4",
    "Standard_F8",
    "Standard_F16",
  ];

  validateAksConfig(config: any): AzureConfigValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Validate location
    if (!config.location) {
      errors.push("Location is required");
    } else if (!this.validLocations.includes(config.location)) {
      warnings.push(`Location '${config.location}' may not be supported`);
    }

    // Validate VM size
    if (!config.nodeSize) {
      errors.push("Node size is required");
    } else if (!this.validVmSizes.includes(config.nodeSize)) {
      warnings.push(`VM size '${config.nodeSize}' may not be supported`);
    }

    // Validate node count
    if (config.nodeCount !== undefined) {
      if (config.nodeCount < 1) {
        errors.push("Node count must be at least 1");
      }
      if (config.nodeCount > 100) {
        warnings.push("Node count is very high, consider cost implications");
      }
    }

    // Validate min/max node counts for auto-scaling
    if (
      config.minNodeCount !== undefined &&
      config.maxNodeCount !== undefined
    ) {
      if (config.minNodeCount > config.maxNodeCount) {
        errors.push("Min node count cannot be greater than max node count");
      }
      if (config.minNodeCount < 1) {
        errors.push("Min node count must be at least 1");
      }
      if (config.maxNodeCount < 1) {
        errors.push("Max node count must be at least 1");
      }
    }

    // Validate Kubernetes version format (if provided)
    if (config.kubernetesVersion) {
      const versionRegex = /^\d+\.\d+\.\d+$/;
      if (!versionRegex.test(config.kubernetesVersion)) {
        warnings.push(
          "Kubernetes version should follow semver format (e.g., 1.25.0)",
        );
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
    };
  }

  validateAzureCredentials(config: any): AzureConfigValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!config.subscriptionId) {
      errors.push("Azure subscription ID is required");
    } else {
      const uuidRegex =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!uuidRegex.test(config.subscriptionId)) {
        errors.push("Invalid subscription ID format");
      }
    }

    if (!config.tenantId) {
      warnings.push("Tenant ID not provided, using default from Azure CLI");
    }

    if (!config.clientId && !config.clientSecret) {
      warnings.push(
        "Service principal credentials not provided, using default authentication",
      );
    } else if (config.clientId && !config.clientSecret) {
      errors.push("Client secret is required when client ID is provided");
    } else if (!config.clientId && config.clientSecret) {
      errors.push("Client ID is required when client secret is provided");
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
    };
  }

  validateResourceNaming(
    name: string,
    resourceType: "cluster" | "resourceGroup" | "nodepool",
  ): AzureConfigValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!name) {
      errors.push(`${resourceType} name is required`);
      return { isValid: false, errors, warnings };
    }

    // General naming rules for Azure resources
    const generalRules = {
      minLength: resourceType === "nodepool" ? 1 : 3,
      maxLength:
        resourceType === "cluster" ? 63 : resourceType === "nodepool" ? 12 : 90,
      allowedPattern:
        resourceType === "nodepool"
          ? /^[a-z][a-z0-9]*$/
          : /^[a-zA-Z0-9-_.()]+$/,
    };

    if (name.length < generalRules.minLength) {
      errors.push(
        `${resourceType} name must be at least ${generalRules.minLength} characters`,
      );
    }

    if (name.length > generalRules.maxLength) {
      errors.push(
        `${resourceType} name cannot exceed ${generalRules.maxLength} characters`,
      );
    }

    if (!generalRules.allowedPattern.test(name)) {
      if (resourceType === "nodepool") {
        errors.push(
          "Node pool name must start with lowercase letter and contain only lowercase letters and numbers",
        );
      } else {
        errors.push(`${resourceType} name contains invalid characters`);
      }
    }

    // Specific rules for different resource types
    if (resourceType === "cluster") {
      if (name.startsWith("-") || name.endsWith("-")) {
        errors.push("Cluster name cannot start or end with hyphen");
      }
    }

    if (resourceType === "resourceGroup") {
      if (name.endsWith(".")) {
        errors.push("Resource group name cannot end with period");
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
    };
  }
}

// Mock Azure configuration generator for testing
class MockAzureConfigGenerator {
  generateValidDevConfig() {
    return {
      location: "East US",
      nodeSize: "Standard_B2s",
      nodeCount: 2,
      minNodeCount: 1,
      maxNodeCount: 3,
      kubernetesVersion: undefined,
    };
  }

  generateValidProdConfig() {
    return {
      location: "East US",
      nodeSize: "Standard_D2s_v3",
      nodeCount: 3,
      minNodeCount: 2,
      maxNodeCount: 5,
      kubernetesVersion: "1.25.0",
    };
  }

  generateInvalidConfig() {
    return {
      location: "Invalid Location",
      nodeSize: "Invalid_VM_Size",
      nodeCount: -1,
      minNodeCount: 5,
      maxNodeCount: 2,
      kubernetesVersion: "invalid-version",
    };
  }

  generateValidAzureCredentials() {
    return {
      subscriptionId: "d3afdbe4-148a-48fa-b5e7-99067428ee6c",
      tenantId: "f4448d86-f650-4c2d-85b8-41a273922549",
      clientId: "53a27e2d-de8a-4806-8288-82fb86e1d127",
      clientSecret: "mock-client-secret",
    };
  }

  generateInvalidAzureCredentials() {
    return {
      subscriptionId: "invalid-subscription-id",
      tenantId: "invalid-tenant-id",
      clientId: "invalid-client-id",
      clientSecret: "", // Empty client secret
    };
  }
}

describe("Azure Infrastructure Utilities", () => {
  let validator: AzureConfigValidator;
  let mockConfigGenerator: MockAzureConfigGenerator;

  beforeEach(() => {
    validator = new AzureConfigValidator();
    mockConfigGenerator = new MockAzureConfigGenerator();
  });

  describe("AzureConfigValidator", () => {
    describe("validateAksConfig", () => {
      it("should validate correct development configuration", () => {
        const config = mockConfigGenerator.generateValidDevConfig();
        const result = validator.validateAksConfig(config);

        expect(result.isValid).toBe(true);
        expect(result.errors).toHaveLength(0);
        expect(result.warnings.length).toBeLessThanOrEqual(1); // May have warnings but should be valid
      });

      it("should validate correct production configuration", () => {
        const config = mockConfigGenerator.generateValidProdConfig();
        const result = validator.validateAksConfig(config);

        expect(result.isValid).toBe(true);
        expect(result.errors).toHaveLength(0);
      });

      it("should identify invalid configuration", () => {
        const config = mockConfigGenerator.generateInvalidConfig();
        const result = validator.validateAksConfig(config);

        expect(result.isValid).toBe(false);
        expect(result.errors.length).toBeGreaterThan(0);
        expect(result.errors).toContain("Node count must be at least 1");
        expect(result.errors).toContain(
          "Min node count cannot be greater than max node count",
        );
      });

      it("should require essential fields", () => {
        const config = {};
        const result = validator.validateAksConfig(config);

        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("Location is required");
        expect(result.errors).toContain("Node size is required");
      });

      it("should validate node count ranges", () => {
        const config = {
          location: "East US",
          nodeSize: "Standard_B2s",
          nodeCount: 150, // Very high
          minNodeCount: 1,
          maxNodeCount: 150,
        };

        const result = validator.validateAksConfig(config);

        expect(result.isValid).toBe(true);
        expect(result.warnings).toContain(
          "Node count is very high, consider cost implications",
        );
      });

      it("should validate Kubernetes version format", () => {
        const config = {
          location: "East US",
          nodeSize: "Standard_B2s",
          kubernetesVersion: "invalid-version",
        };

        const result = validator.validateAksConfig(config);

        expect(result.warnings).toContain(
          "Kubernetes version should follow semver format (e.g., 1.25.0)",
        );
      });

      it("should validate auto-scaling configuration", () => {
        const testCases = [
          {
            config: { minNodeCount: 3, maxNodeCount: 2 },
            expectedError:
              "Min node count cannot be greater than max node count",
          },
          {
            config: { minNodeCount: 0, maxNodeCount: 5 },
            expectedError: "Min node count must be at least 1",
          },
          {
            config: { minNodeCount: 1, maxNodeCount: 0 },
            expectedError: "Max node count must be at least 1",
          },
        ];

        testCases.forEach(({ config, expectedError }) => {
          const result = validator.validateAksConfig({
            location: "East US",
            nodeSize: "Standard_B2s",
            ...config,
          });

          expect(result.isValid).toBe(false);
          expect(result.errors).toContain(expectedError);
        });
      });
    });

    describe("validateAzureCredentials", () => {
      it("should validate correct Azure credentials", () => {
        const credentials = mockConfigGenerator.generateValidAzureCredentials();
        const result = validator.validateAzureCredentials(credentials);

        expect(result.isValid).toBe(true);
        expect(result.errors).toHaveLength(0);
      });

      it("should identify invalid Azure credentials", () => {
        const credentials =
          mockConfigGenerator.generateInvalidAzureCredentials();
        const result = validator.validateAzureCredentials(credentials);

        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("Invalid subscription ID format");
        expect(result.errors).toContain(
          "Client secret is required when client ID is provided",
        );
      });

      it("should require subscription ID", () => {
        const credentials = {};
        const result = validator.validateAzureCredentials(credentials);

        expect(result.isValid).toBe(false);
        expect(result.errors).toContain("Azure subscription ID is required");
      });

      it("should validate subscription ID format", () => {
        const testCases = [
          "d3afdbe4-148a-48fa-b5e7-99067428ee6c", // Valid
          "invalid-subscription-id", // Invalid
          "12345678123412341234123456789012", // No hyphens
          "12345678-1234-1234-1234", // Too short
        ];

        testCases.forEach((subscriptionId, index) => {
          const result = validator.validateAzureCredentials({ subscriptionId });

          if (index === 0) {
            expect(result.isValid).toBe(true);
          } else {
            expect(result.isValid).toBe(false);
            expect(result.errors).toContain("Invalid subscription ID format");
          }
        });
      });

      it("should handle partial service principal credentials", () => {
        const testCases = [
          {
            credentials: { clientId: "test-client-id" },
            expectedError:
              "Client secret is required when client ID is provided",
          },
          {
            credentials: { clientSecret: "test-client-secret" },
            expectedError:
              "Client ID is required when client secret is provided",
          },
        ];

        testCases.forEach(({ credentials, expectedError }) => {
          const result = validator.validateAzureCredentials({
            subscriptionId: "12345678-1234-1234-1234-123456789012",
            ...credentials,
          });

          expect(result.isValid).toBe(false);
          expect(result.errors).toContain(expectedError);
        });
      });
    });

    describe("validateResourceNaming", () => {
      it("should validate cluster names", () => {
        const validNames = ["my-cluster", "cluster123", "test-aks-cluster"];
        const invalidNames = ["", "cl", "-cluster", "cluster-", "a".repeat(64)];

        validNames.forEach((name) => {
          const result = validator.validateResourceNaming(name, "cluster");
          expect(result.isValid).toBe(true);
        });

        invalidNames.forEach((name) => {
          const result = validator.validateResourceNaming(name, "cluster");
          expect(result.isValid).toBe(false);
        });
      });

      it("should validate resource group names", () => {
        const validNames = ["my-resource-group", "rg123", "test_rg"];
        const invalidNames = ["", "rg", "resource-group."];

        validNames.forEach((name) => {
          const result = validator.validateResourceNaming(
            name,
            "resourceGroup",
          );
          expect(result.isValid).toBe(true);
        });

        invalidNames.forEach((name) => {
          const result = validator.validateResourceNaming(
            name,
            "resourceGroup",
          );
          expect(result.isValid).toBe(false);
        });
      });

      it("should validate nodepool names", () => {
        const validNames = ["nodepool1", "agentpool", "system"];
        const invalidNames = [
          "",
          "NodePool1",
          "node-pool",
          "1nodepool",
          "verylongnodepoolname",
        ];

        validNames.forEach((name) => {
          const result = validator.validateResourceNaming(name, "nodepool");
          expect(result.isValid).toBe(true);
        });

        invalidNames.forEach((name) => {
          const result = validator.validateResourceNaming(name, "nodepool");
          expect(result.isValid).toBe(false);
        });
      });

      it("should provide specific error messages for naming violations", () => {
        const result = validator.validateResourceNaming("", "cluster");
        expect(result.errors).toContain("cluster name is required");

        const longNameResult = validator.validateResourceNaming(
          "a".repeat(64),
          "cluster",
        );
        expect(longNameResult.errors).toContain(
          "cluster name cannot exceed 63 characters",
        );

        const hyphenResult = validator.validateResourceNaming(
          "-cluster",
          "cluster",
        );
        expect(hyphenResult.errors).toContain(
          "Cluster name cannot start or end with hyphen",
        );
      });
    });
  });

  describe("MockAzureConfigGenerator", () => {
    it("should generate valid development configuration", () => {
      const config = mockConfigGenerator.generateValidDevConfig();
      const result = validator.validateAksConfig(config);

      expect(result.isValid).toBe(true);
      expect(config.nodeSize).toBe("Standard_B2s");
      expect(config.nodeCount).toBe(2);
      expect(config.location).toBe("East US");
    });

    it("should generate valid production configuration", () => {
      const config = mockConfigGenerator.generateValidProdConfig();
      const result = validator.validateAksConfig(config);

      expect(result.isValid).toBe(true);
      expect(config.nodeSize).toBe("Standard_D2s_v3");
      expect(config.nodeCount).toBe(3);
      expect(config.kubernetesVersion).toBe("1.25.0");
    });

    it("should generate invalid configuration for testing", () => {
      const config = mockConfigGenerator.generateInvalidConfig();
      const result = validator.validateAksConfig(config);

      expect(result.isValid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it("should generate valid Azure credentials", () => {
      const credentials = mockConfigGenerator.generateValidAzureCredentials();
      const result = validator.validateAzureCredentials(credentials);

      expect(result.isValid).toBe(true);
      expect(credentials.subscriptionId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
    });
  });

  describe("Integration Tests", () => {
    it("should validate complete Azure infrastructure configuration", () => {
      const aksConfig = mockConfigGenerator.generateValidProdConfig();
      const azureCredentials =
        mockConfigGenerator.generateValidAzureCredentials();
      const clusterName = "production-cluster";
      const resourceGroupName = "production-rg";

      const aksValidation = validator.validateAksConfig(aksConfig);
      const credentialsValidation =
        validator.validateAzureCredentials(azureCredentials);
      const clusterNameValidation = validator.validateResourceNaming(
        clusterName,
        "cluster",
      );
      const rgNameValidation = validator.validateResourceNaming(
        resourceGroupName,
        "resourceGroup",
      );

      expect(aksValidation.isValid).toBe(true);
      expect(credentialsValidation.isValid).toBe(true);
      expect(clusterNameValidation.isValid).toBe(true);
      expect(rgNameValidation.isValid).toBe(true);
    });

    it("should handle mixed valid and invalid configurations", () => {
      const validAksConfig = mockConfigGenerator.generateValidDevConfig();
      const invalidCredentials =
        mockConfigGenerator.generateInvalidAzureCredentials();

      const aksValidation = validator.validateAksConfig(validAksConfig);
      const credentialsValidation =
        validator.validateAzureCredentials(invalidCredentials);

      expect(aksValidation.isValid).toBe(true);
      expect(credentialsValidation.isValid).toBe(false);
    });

    it("should collect all validation errors across different components", () => {
      const invalidAksConfig = mockConfigGenerator.generateInvalidConfig();
      const invalidCredentials =
        mockConfigGenerator.generateInvalidAzureCredentials();
      const invalidClusterName = "";

      const aksValidation = validator.validateAksConfig(invalidAksConfig);
      const credentialsValidation =
        validator.validateAzureCredentials(invalidCredentials);
      const nameValidation = validator.validateResourceNaming(
        invalidClusterName,
        "cluster",
      );

      const allErrors = [
        ...aksValidation.errors,
        ...credentialsValidation.errors,
        ...nameValidation.errors,
      ];

      expect(allErrors.length).toBeGreaterThan(0);
      expect(allErrors).toContain("Node count must be at least 1");
      expect(allErrors).toContain("Invalid subscription ID format");
      expect(allErrors).toContain("cluster name is required");
    });
  });
});
