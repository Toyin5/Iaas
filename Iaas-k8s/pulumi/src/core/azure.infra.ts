import * as azure from "@pulumi/azure-native";
import * as pulumi from "@pulumi/pulumi";
import { ClusterLookupResult } from "../types/index.js";

// AKS configuration interface
interface AksConfig {
  location: string;
  nodeSize: string;
  nodeCount: number;
  minNodeCount: number;
  maxNodeCount: number;
  kubernetesVersion?: string;
}

const devAksConfig: AksConfig = {
  location: "East US",
  nodeSize: "Standard_B2s",
  nodeCount: 2,
  minNodeCount: 1,
  maxNodeCount: 3,
  kubernetesVersion: undefined,
};

const prodAksConfig: AksConfig = {
  location: "East US",
  nodeSize: "Standard_D2s_v3",
  nodeCount: 3,
  minNodeCount: 2,
  maxNodeCount: 5,
  kubernetesVersion: undefined,
};

/**
 * Create an AKS cluster and return kubeconfig and metadata.
 * This is a simple, opinionated implementation intended to match the
 * structure used by the AWS and GCP helpers in this repository.
 */
export function createAksCluster(name: string, stack: string) {
  const config = stack === "prod" ? prodAksConfig : devAksConfig;
  const azureCfg = new pulumi.Config("azure-native");
  const resourceGroupName = azureCfg.get("resourceGroupName") || `${name}-rg`;

  pulumi.log.info(`Creating AKS cluster: ${name} in ${config.location}`);

  // Create (or reference) a resource group
  const resourceGroup = new azure.resources.ResourceGroup(
    `${name}-rg`,
    {
      resourceGroupName: resourceGroupName,
      location: config.location,
    }
  );

  // Minimal AKS cluster
  const cluster = new azure.containerservice.ManagedCluster(`${name}-aks`, {
    resourceGroupName: resourceGroup.name,
    location: resourceGroup.location,
    dnsPrefix: name,
    kubernetesVersion: config.kubernetesVersion,
    agentPoolProfiles: [
      {
        name: "nodepool1",
        count: config.nodeCount,
        vmSize: config.nodeSize,
        mode: "System",
        enableAutoScaling: true,
        minCount: config.minNodeCount,
        maxCount: config.maxNodeCount,
      },
    ],
    identity: {
      type: azure.containerservice.ResourceIdentityType.SystemAssigned,
    },
    networkProfile: {
      networkPlugin: "kubenet",
      loadBalancerSku: "standard",
    },
  });

  // Fetch kubeconfig from the cluster credentials
  const creds = azure.containerservice.listManagedClusterUserCredentialsOutput({
    resourceGroupName: resourceGroup.name,
    resourceName: cluster.name,
  });

  const kubeconfig = creds.apply((c: any) =>
    c.kubeconfigs && c.kubeconfigs.length > 0
      ? Buffer.from(c.kubeconfigs[0].value, "base64").toString()
      : ""
  );

  return {
    kubeconfig: kubeconfig,
    clusterName: cluster.name,
    resourceGroupName: resourceGroup.name,
    location: config.location,
    cluster: cluster,
  };
}

/**
 * Lookup a shared AKS cluster by name. Returns a Pulumi Output wrapping ClusterLookupResult.
 */
export function lookupSharedAksClusterSync(
  name: string
): pulumi.Output<ClusterLookupResult> {
  const azureCfg = new pulumi.Config("azure-native");
  const resourceGroupName = azureCfg.require("resourceGroupName");

  pulumi.log.info(`Looking up shared AKS cluster: ${name} in ${resourceGroupName}`);

  // Attempt to get the existing managed cluster
  const existing = azure.containerservice.getManagedClusterOutput({
    resourceGroupName: resourceGroupName,
    resourceName: name,
  });

  const lookup = existing.apply((cluster: any) => {
    if (cluster && cluster.id) {
      const creds = azure.containerservice.listManagedClusterUserCredentialsOutput({
        resourceGroupName: resourceGroupName,
        resourceName: cluster.name,
      });

      const kube = creds.apply((c: any) =>
        c.kubeconfigs && c.kubeconfigs.length > 0
          ? Buffer.from(c.kubeconfigs[0].value, "base64").toString()
          : ""
      );

      return kube.apply((kc: any) => ({
        exists: true,
        kubeconfig: kc,
        clusterName: cluster.name,
        resourceGroupName: resourceGroupName,
        location: cluster.location,
      }));
    }

    return {
      exists: false,
      kubeconfig: "",
      clusterName: "",
      resourceGroupName: resourceGroupName,
      location: "",
    };
  });

  return pulumi.output(lookup);
}
