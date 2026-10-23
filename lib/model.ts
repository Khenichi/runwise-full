import modelData from "@/ml/artifacts/model.json";
import type { ModelFeatures } from "@/lib/features";

export type Intensity = "rendah" | "sedang" | "tinggi";

type ModelFile = {
  model_type: "kmeans";
  selected_algorithm: string;
  k: number;
  features: string[];
  scaler: {
    mean: number[];
    scale: number[];
  };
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

function squaredDistance(a: number[], b: number[]): number {
  return a.reduce(
    (sum, value, index) => sum + Math.pow(value - b[index], 2),
    0,
  );
}

function validateModel(features: ModelFeatures): number[] {
  const input: Record<string, number> = {
    ...features,
  };

  if (!Array.isArray(model.features) || model.features.length === 0) {
    throw new Error("Model ML tidak memiliki daftar fitur.");
  }

  const missingFeatures = model.features.filter(
    (name) => !Number.isFinite(input[name]),
  );

  if (missingFeatures.length > 0) {
    throw new Error(
      "Model ML belum sinkron dengan feature engineering. " +
        "Fitur yang tidak tersedia: " +
        missingFeatures.join(", "),
    );
  }

  const featureCount = model.features.length;

  if (
    model.scaler.mean.length !== featureCount ||
    model.scaler.scale.length !== featureCount ||
    model.centroids.length !== model.k ||
    model.centroids.some((centroid) => centroid.length !== featureCount)
  ) {
    throw new Error("Dimensi model, scaler, dan centroid tidak sesuai.");
  }

  if (
    model.scaler.mean.some((value) => !Number.isFinite(value)) ||
    model.scaler.scale.some((value) => !Number.isFinite(value) || value <= 0) ||
    model.centroids.some((centroid) =>
      centroid.some((value) => !Number.isFinite(value)),
    )
  ) {
    throw new Error(
      "Model ML memiliki nilai scaler atau centroid tidak valid.",
    );
  }

  return model.features.map((name) => input[name]);
}

export function predictCluster(features: ModelFeatures) {
  const raw = validateModel(features);

  const standardized = raw.map(
    (value, index) =>
      (value - model.scaler.mean[index]) / model.scaler.scale[index],
  );

  const distances = model.centroids.map((centroid) =>
    squaredDistance(standardized, centroid),
  );

  const best = distances.indexOf(Math.min(...distances));

  // Gunakan label cluster dari artifact jika tersedia,
  // bukan selalu mengasumsikan label = index centroid.
  const clusterLabel = model.clusters[best]?.cluster_label ?? best;

  return {
    clusterLabel,
    standardized,
    distances,
  };
}

export function getFrequencyRecommendation(
  clusterLabel: number,
  intensity: Intensity,
): number {
  const cluster = model.clusters.find(
    (item) => item.cluster_label === clusterLabel,
  );

  if (!cluster) {
    throw new Error(`Konfigurasi cluster ${clusterLabel} tidak ditemukan.`);
  }

  const frequency = cluster.frequency_rules[intensity];

  if (!Number.isFinite(frequency) || frequency < 0) {
    throw new Error(
      `Rekomendasi frekuensi tidak valid untuk cluster ${clusterLabel}.`,
    );
  }

  return frequency;
}

export function getModelSummary() {
  return model;
}
