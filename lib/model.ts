import modelData from "@/ml/artifacts/model.json";

export type Intensity = "rendah" | "sedang" | "tinggi";

export type ModelFeatures = {
  distance_last_7d: number;
  duration_last_7d: number;
  avg_hr_last_7d: number;
  avg_pace_last_7d: number;
  average_hr: number;
  pct_peak: number;
  hr_zone_load: number;
  rest_hours: number;
};

type ModelFile = {
  model_type: "kmeans";
  selected_algorithm: string;
  k: number;
  features: (keyof ModelFeatures)[];
  scaler: { mean: number[]; scale: number[] };
  centroids: number[][];
  clusters: Array<{
    cluster_label: number;
    baseline_frequency: number;
    frequency_rules: Record<Intensity, number>;
    profile: Record<string, number>;
  }>;
  evaluation: {
    silhouette_score: number;
    davies_bouldin_index: number;
    calinski_harabasz_index: number;
  };
};

const model = modelData as ModelFile;

function squaredDistance(a: number[], b: number[]) {
  return a.reduce((sum, v, i) => sum + Math.pow(v - b[i], 2), 0);
}

export function predictCluster(features: ModelFeatures) {
  const raw = model.features.map((name) => Number(features[name]));
  const standardized = raw.map((v, i) => (v - model.scaler.mean[i]) / model.scaler.scale[i]);
  const distances = model.centroids.map((centroid) => squaredDistance(standardized, centroid));
  let best = 0;
  for (let i = 1; i < distances.length; i++) {
    if (distances[i] < distances[best]) best = i;
  }
  return { clusterLabel: best, standardized, distances };
}

export function getFrequencyRecommendation(clusterLabel: number, intensity: Intensity) {
  const cluster = model.clusters.find((c) => c.cluster_label === clusterLabel);
  if (!cluster) throw new Error("Cluster configuration not found.");
  return cluster.frequency_rules[intensity];
}

export function getModelSummary() {
  return model;
}
