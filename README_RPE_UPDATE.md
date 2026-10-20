# RunWise — Input Manual + RPE (versi 9 fitur screenshot)

## Apa yang berubah
- UI Rekomendasi dan Tracking: waktu, jarak, durasi, Average HR, Maximum HR dan **RPE subjektif slider 1–10**. Tidak perlu mengisi data HR berderet, `bpm_std`, atau unggah CSV.
- Profil: usia dari `users.birth_date`.
- Preprocessing: `runs_last_7d`, `distance_last_7d`, `duration_last_7d`, `avg_pct_hrmax_last_7d`, `avg_pace_last_7d`, `avg_pct_hrmax`, `max_pct_hrmax`, `rpe`, `rest_hours` (urutan pada screenshot).
- Model K=2 tetap memerlukan **9 fitur** dengan scaler dan centroid asli dari notebook yang melatih model 9 fitur itu. `lib/runwise-model.json` saat ini masih placeholder. Jalankan `ml/export_colab_model.py` di sesi Colab asli, salin JSON hasilnya ke `lib/runwise-model.json`. Tanpa artefak ini, prediksi sengaja tidak berjalan dan tidak menyimpan aktivitas baru.
- Periksa definisi jendela 7 hari dan `rest_hours` di notebook: implementasi saat ini memakai **sesi sebelumnya** selama rentang [t-7 hari, t) dan jam sejak **akhir sesi sebelumnya**. Kesamaan dengan training harus diverifikasi.
- **JANGAN** memakai JSON/model K=2 8 fitur sebelumnya. Urutan dan jumlah fiturnya berbeda.
- Jika data training `rpe` sebenarnya dihitung dari HR, data RPE subjektif dari pengguna mempunyai definisi berbeda. Lakukan validasi ulang atau training ulang; jangan mengklaim hasil prediksi sudah setara dengan eksperimen lama.

## Database
Jangan buat ulang database. Backup lalu jalankan `supabase/migrations/20261019_k2.sql` satu kali. Skema `running_activity.rpe` **sudah ada** pada project asli. Kolom historis `bpm_std` / `hr_samples` tidak dihapus.

## Jalankan
Simpan `.env.local` milikmu di root folder `runwise` (tidak disertakan demi keamanan), jalankan `npm install` lalu `npm run dev`.

Penting: riwayat sebelum migrasi mungkin tidak memiliki `age_years`; program menghitungnya dari `birth_date` profil saat membuat fitur. Data 7 hari dihitung hanya dari sesi sebelumnya.
