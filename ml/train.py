# DEPRECATED: this script belongs to the older eight-feature configuration.
# Use the final Colab notebook and ml/export_colab_model.py for the current K=2 model.
raise SystemExit("Old training pipeline disabled: this file uses features from the previous model. Use the final K=2 Colab pipeline and export scaler/centroids.")

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.cluster import AgglomerativeClustering, KMeans
from sklearn.metrics import calinski_harabasz_score, davies_bouldin_score, silhouette_score
from sklearn.mixture import GaussianMixture
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parent
DATA_FILE = ROOT / "data" / "pmdata_final_prepared.csv"
ARTIFACT_DIR = ROOT / "artifacts"
ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)

# Latest agreed pipeline: runs_last_7d is retained for frequency interpretation,
# not used as an input dimension for clustering.
FEATURES = [
    "distance_last_7d",
    "duration_last_7d",
    "avg_hr_last_7d",
    "avg_pace_last_7d",
    "average_hr",
    "pct_peak",
    "hr_zone_load",
    "rest_hours",
]
INTERPRETATION_FEATURE = "runs_last_7d"


def evaluate(labels: np.ndarray, x_scaled: np.ndarray) -> dict[str, float]:
    return {
        "silhouette_score": float(silhouette_score(x_scaled, labels)),
        "davies_bouldin_index": float(davies_bouldin_score(x_scaled, labels)),
        "calinski_harabasz_index": float(calinski_harabasz_score(x_scaled, labels)),
    }


def main() -> None:
    df = pd.read_csv(DATA_FILE)
    required = FEATURES + [INTERPRETATION_FEATURE]
    missing = [c for c in required if c not in df.columns]
    if missing:
        raise ValueError(f"Missing columns: {missing}")

    x = df[FEATURES].replace([np.inf, -np.inf], np.nan).copy()
    x = x.fillna(x.median(numeric_only=True))

    scaler = StandardScaler()
    x_scaled = scaler.fit_transform(x)

    evaluation_rows: list[dict] = []
    for k in range(2, 7):
        km = KMeans(n_clusters=k, random_state=42, n_init=10)
        km_labels = km.fit_predict(x_scaled)
        evaluation_rows.append({"algorithm": "KMeans", "k": k, **evaluate(km_labels, x_scaled)})

        hc = AgglomerativeClustering(n_clusters=k, linkage="ward")
        hc_labels = hc.fit_predict(x_scaled)
        evaluation_rows.append({"algorithm": "Hierarchical", "k": k, **evaluate(hc_labels, x_scaled)})

        gmm = GaussianMixture(n_components=k, random_state=42)
        gmm_labels = gmm.fit(x_scaled).predict(x_scaled)
        evaluation_rows.append({"algorithm": "GMM", "k": k, **evaluate(gmm_labels, x_scaled)})

    evaluation_df = pd.DataFrame(evaluation_rows)
    evaluation_df.to_csv(ARTIFACT_DIR / "clustering_evaluation.csv", index=False)

    # Selection criterion used by this reproducible implementation:
    # highest Silhouette Score, then CH score as secondary ordering.
    best = evaluation_df.sort_values(
        ["silhouette_score", "calinski_harabasz_index"],
        ascending=[False, False],
    ).iloc[0]

    if best["algorithm"] != "KMeans":
        raise RuntimeError(
            f"Best model became {best['algorithm']} k={best['k']}; "
            "the web inference exporter is implemented for K-Means."
        )

    final_model = KMeans(n_clusters=int(best["k"]), random_state=42, n_init=10)
    labels = final_model.fit_predict(x_scaled)

    result_df = df.copy()
    result_df["cluster_label"] = labels
    result_df.to_csv(ARTIFACT_DIR / "pmdata_clustering_result.csv", index=False)

    profile_cols = [INTERPRETATION_FEATURE] + FEATURES
    profile = result_df.groupby("cluster_label")[profile_cols].mean().reset_index()
    profile.to_csv(ARTIFACT_DIR / "cluster_profile.csv", index=False)

    clusters = []
    for label in sorted(np.unique(labels)):
        subset = result_df[result_df["cluster_label"] == label]
        baseline = max(1, int(round(float(subset[INTERPRETATION_FEATURE].median()))))
        clusters.append(
            {
                "cluster_label": int(label),
                "size": int(len(subset)),
                "baseline_frequency": baseline,
                "mean_runs_last_7d": float(subset[INTERPRETATION_FEATURE].mean()),
                "median_runs_last_7d": float(subset[INTERPRETATION_FEATURE].median()),
                "profile": {name: float(subset[name].mean()) for name in FEATURES},
                "frequency_rules": {
                    "rendah": max(1, baseline - 1),
                    "sedang": baseline,
                    "tinggi": min(7, baseline + 1),
                },
            }
        )

    model_json = {
        "model_type": "kmeans",
        "selected_algorithm": "KMeans",
        "k": int(best["k"]),
        "random_state": 42,
        "n_init": 10,
        "features": FEATURES,
        "interpretation_feature": INTERPRETATION_FEATURE,
        "scaler": {
            "mean": [float(v) for v in scaler.mean_],
            "scale": [float(v) for v in scaler.scale_],
        },
        "centroids": [[float(v) for v in row] for row in final_model.cluster_centers_],
        "evaluation": {
            "silhouette_score": float(best["silhouette_score"]),
            "davies_bouldin_index": float(best["davies_bouldin_index"]),
            "calinski_harabasz_index": float(best["calinski_harabasz_index"]),
        },
        "clusters": clusters,
        "recommendation_rule_note": (
            "Prototype operational mapping: cluster median runs_last_7d is used as baseline; "
            "rendah=baseline-1, sedang=baseline, tinggi=baseline+1 (bounded 1..7). "
            "Replace with the final coach/literature-validated mapping before making research claims."
        ),
    }
    (ARTIFACT_DIR / "model.json").write_text(json.dumps(model_json, indent=2), encoding="utf-8")

    print("Training complete")
    print(evaluation_df.sort_values("silhouette_score", ascending=False).head(10).to_string(index=False))
    print("Selected:", best["algorithm"], "k=", int(best["k"]))
    print("Artifacts:", ARTIFACT_DIR)


if __name__ == "__main__":
    main()
