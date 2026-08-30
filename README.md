# RunWise — Full Working Project

RunWise is a Next.js + Supabase implementation of the running-frequency recommendation system discussed for the thesis project.

## Included

- Supabase email/password authentication
- Automatic `auth.users` -> `public.users` profile trigger
- Row Level Security (each user only sees their own data)
- Dashboard from real `running_activity` data
- Monthly distance chart (last 6 months)
- Recommendation form that saves the activity to Supabase
- 7-day historical feature engineering from stored activities
- `pct_peak` and `hr_zone_load` computed from HR-zone minutes using the same formula as the PMData feature engineering script
- Standardization using the **training scaler parameters**
- K-Means inference using exported **training centroids**
- Recommendation saved to `recommendation`
- Activities used by each recommendation linked through `recommendation_activity`
- Tracking page computed from recommendation target + actual activity history
- Reproducible Python training pipeline and the PMData prepared CSV

## Model configuration in this project

This project follows the latest preprocessing configuration used in the source script:

**8 clustering features**

1. `distance_last_7d`
2. `duration_last_7d`
3. `avg_hr_last_7d`
4. `avg_pace_last_7d`
5. `average_hr`
6. `pct_peak`
7. `hr_zone_load`
8. `rest_hours`

`runs_last_7d` is retained for **frequency interpretation**, not as a clustering dimension.

The included training run compares K-Means, Agglomerative Hierarchical Clustering, and GMM for k=2..6. With the included prepared dataset, the selected model is K-Means k=2 by the highest Silhouette Score. The exact metrics are in `ml/artifacts/clustering_evaluation.csv` and the exported web model is `ml/artifacts/model.json`.

### Important research note

The **cluster + intensity -> weekly frequency mapping** was not present as a finalized numeric matrix in the retrieved thesis/source materials. To keep the application technically runnable, `ml/train.py` uses an explicit prototype rule:

- baseline = median `runs_last_7d` in that cluster
- `rendah` = baseline - 1
- `sedang` = baseline
- `tinggi` = baseline + 1
- bounded to 1..7 sessions/week

This makes the software work end-to-end, but **replace this numeric mapping with the final coach/literature-validated mapping before presenting it as the research's validated recommendation rule**.

## 1. Supabase

The supplied `.env.local` is already filled with the project URL and anon/public key provided in chat.

Open Supabase -> SQL Editor and run:

`supabase/schema.sql`

If the four tables already exist, the `create table if not exists` statements are safe; the file also installs the auth profile trigger and RLS policies.

## 2. Install and run web

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

Flow:

1. Register at `/register`
2. Verify email if Supabase email confirmation is enabled
3. Login at `/login`
4. Dashboard will be empty initially
5. Open `/recommendation`, enter a running session + HR-zone durations
6. The session is stored, model inference runs, recommendation is stored
7. Dashboard and Tracking immediately use the saved data

## 3. Retrain the model

Create a Python virtual environment, install:

```bash
pip install -r ml/requirements.txt
python ml/train.py
```

This regenerates:

- `ml/artifacts/clustering_evaluation.csv`
- `ml/artifacts/cluster_profile.csv`
- `ml/artifacts/pmdata_clustering_result.csv`
- `ml/artifacts/model.json`

No retraining occurs when an application user asks for a recommendation. The web only uses the already-fitted scaler and selected model exported in `model.json`.

## Data flow

```text
User login
  -> Supabase Auth
  -> public.users

Recommendation input
  -> fetch previous 7-day running_activity
  -> feature engineering
  -> scaler fitted during PMData training
  -> K-Means centroid prediction
  -> cluster_label
  -> cluster + selected intensity
  -> recommended_frequency_per_week
  -> save recommendation + recommendation_activity

Dashboard
  -> public.users + running_activity + latest recommendation

Tracking
  -> latest recommended frequency + weekly running_activity counts
```

## Database tables

- `users`
- `running_activity`
- `recommendation`
- `recommendation_activity`

The UI does not store a separate tracking table; tracking is calculated from existing activity and recommendation records.
