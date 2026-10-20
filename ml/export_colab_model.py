# Run in SAME Colab session after fitting the final StandardScaler and KMeans(k=2).
# Replace variable names `scaler` and `kmeans` with actual fitted objects in notebook.
import json

FEATURES = [
    'runs_last_7d', 'distance_last_7d', 'duration_last_7d',
    'avg_pct_hrmax_last_7d', 'avg_pace_last_7d',
    'avg_pct_hrmax', 'max_pct_hrmax', 'rpe', 'rest_hours'
]

assert kmeans.n_clusters == 2
assert len(scaler.mean_) == len(FEATURES) == 9
payload = {
    'version': 'kmeans-k2-nine-features-original',
    'feature_names': FEATURES,
    'scaler_mean': scaler.mean_.tolist(),
    'scaler_scale': scaler.scale_.tolist(),
    'cluster_centers_scaled': kmeans.cluster_centers_.tolist(),
}
with open('runwise-model.json','w',encoding='utf-8') as f:
    json.dump(payload,f,indent=2)
print('Copy runwise-model.json into src/lib/runwise-model.json')
# Preserve original label numbers: DO NOT reorder clusters.
