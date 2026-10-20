# RunWise — upgraded project (K-Means K=2)

This project was reconstructed from the user's `runwise-full (2).zip` with existing Next.js layout, dashboard, authentication and Supabase code kept in place. Changes are concentrated in the recommendation/tracking routes, `lib/runwise-engine.ts` and an additive SQL migration.

## Installation

1. Backup Supabase database. Run `supabase/migrations/20261019_k2.sql` in SQL Editor. **Do NOT rerun `supabase/schema.sql` on production.** This migration retains old tables/data.
2. Copy your existing `.env.local` to the project directory on your machine. It was deliberately excluded from this ZIP.
3. Export the fitted scaler and K-Means model from your **final** eight-feature Colab session using `ml/export_colab_model.py` and place the resulting JSON at `lib/runwise-model.json` (not `ml/artifacts/model.json`). The bundled placeholder is intentionally invalid; predictions will not run until replaced.
4. `npm install`, `npm run build`, `npm run dev`.
5. Test inference against actual final notebook labeled rows; confirm feature order, HRmax equation, previous-7-day treatment and rest calculation match training.

## Changes

- `app/(app)/recommendation/page.tsx`: new eight-feature input and Aerobic / Tempo / Interval / Recovery goals; reads history from Supabase and computes K=2 prediction.
- `app/(app)/tracking/page.tsx`: displays 7-day structured plan and permits logging actual sessions.
- `lib/runwise-engine.ts`: feature engineering, StandardScaler inference, and preliminary rule-based planner.
- `lib/runwise-model.json`: placeholder until actual trained centroid/scaler is exported.
- `supabase/migrations/20261019_k2.sql`: adds nullable columns; old records intact.

## Research and operational limitations

- **Model inference cannot be validated** because the final trained scaler/centroids are not inside the uploaded ZIP. The old model at `ml/artifacts/model.json` is a different feature set and MUST NOT be reused.
- The old `ml/train.py` is disabled to prevent accidental retraining of the obsolete feature set.
- Cluster profiles indicate Cluster 0 = higher training volume, Cluster 1 = lower volume in the final notebook, but check label IDs when exporting.
- `bpm_std` requires intra-session HR readings or precomputed standard deviation; it cannot be computed from mean and peak only.
- The current prototype refuses model inference without a prior session for `rest_hours`. New users require sufficient history.
- The frequency and session durations are preliminary, coach validation required.
- Currently activity and recommendation writes are not atomic; consider a Supabase RPC to make them transactional.
- Added fields are nullable for legacy data compatibility. Existing `selected_intensity` is still populated for old screens.
- Only the project archive was inspected; without installed dependencies and Supabase access, a full runtime build and database integration test could not be completed.

## Input final (tanpa RPE)
Input sesi: start_time, distance_km, duration_min, average_hr, peak_hr, bpm_std. Usia dipakai untuk estimasi HRmax (dari profil atau input). RPE tidak diminta lagi. Migrasi melepas NOT NULL kolom RPE tanpa menghapus data historis.

## Input sederhana + preprocessing (revisi)

Input halaman Recommendation dan Tracking kini **tanggal/waktu, jarak, durasi, dan HR time series** (paste BPM atau unggah CSV/TXT). Tanggal lahir dibaca otomatis dari tabel `public.users` untuk estimasi HRmax. Sistem menghitung `pace_min_per_km`, `average_hr`, `peak_hr`, dan `bpm_std` (sample std, ddof=1) dari data HR. Riwayat 7 hari dan `rest_hours` dihitung dari aktivitas tersimpan. Data mentah BPM disimpan di `running_activity.hr_samples` untuk audit preprocessing; jaga RLS dan privasinya.

Format HR: `112,118,123,140`, satu BPM per baris, CSV dengan header `bpm`, `hr`, atau `heart_rate`, atau `timestamp,bpm`. Data harus benar-benar dari smartwatch, bukan contoh buatan untuk prediksi. Tidak bisa mendapatkan `bpm_std` hanya dari Average HR dan Max HR. **Cocokkan rumus standar deviasi (`ddof=1`) dan aturan jendela 7 hari dengan notebook Colab final.**

**PENTING:** file `lib/runwise-model.json` masih placeholder sampai scaler dan centroid model final diekspor. Tanpa file model valid, prediksi akan menampilkan error, bukan angka karangan. Untuk pengguna baru, minimal ada satu sesi sebelumnya untuk menghitung `rest_hours` sesuai desain saat ini; masukkan minimal dua sesi dengan waktu berbeda.


## Perbaikan profil Supabase (2026-10-20)

Autentikasi dan konfigurasi Supabase **tetap mengikuti project pertama**.
Jika login berhasil tetapi profil di Dashboard tidak tampil, jalankan
`supabase/migrations/20261020_sync_existing_auth_profiles.sql` melalui SQL Editor setelah backup.
SQL ini membuat profil yang hilang berdasarkan metadata `auth.users`, tanpa menimpa profil lama.
Jika metadata registrasi tidak tersedia, nilai default dipakai; periksa/benahi profil secara manual.
Dashboard kini memakai metadata autentikasi sebagai fallback tampilan dan menampilkan peringatan jika baris profil belum ditemukan.
Jangan menjalankan `supabase/schema.sql` untuk reset database existing.
Prediksi model masih memerlukan parameter scaler/centroid training final.
