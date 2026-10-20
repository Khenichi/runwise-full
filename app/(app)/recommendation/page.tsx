"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import PageHeader from "@/components/PageHeader";
import { supabase } from "@/lib/supabase";
import { buildFeatures, makePlan, predictCluster } from "@/lib/runwise-engine";
import type { ActivityRow, Goal, PlanDay } from "@/lib/runwise-engine";
import { ageOnDate } from "@/lib/hr-preprocessing";

type FormRow = {
  id: string;
  startTime: string;
  distance: string;
  duration: string;
  averageHr: string;
  peakHr: string;
  rpe: number;
};
const newRow = (): FormRow => ({
  id: `${Date.now()}-${Math.random()}`,
  startTime: "",
  distance: "",
  duration: "",
  averageHr: "",
  peakHr: "",
  rpe: 5,
});
const goals: { value: Goal; label: string; detail: string }[] = [
  {
    value: "AEROBIC",
    label: "Aerobic Base",
    detail: "Daya tahan, mayoritas easy run",
  },
  {
    value: "TEMPO",
    label: "Tempo / Threshold",
    detail: "Easy run dengan maksimal 1 sesi tempo bersyarat",
  },
  {
    value: "INTERVAL",
    label: "Interval / Speed",
    detail: "Easy run dengan maksimal 1 sesi interval bersyarat",
  },
  {
    value: "RECOVERY",
    label: "Recovery / Easy",
    detail: "Latihan ringan dan pemulihan",
  },
];
const dayNames = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
  "Minggu",
];
const typeNames: Record<string, string> = {
  EASY: "Easy Run",
  LONG_EASY: "Long Easy",
  TEMPO: "Tempo",
  INTERVAL: "Interval",
  RECOVERY: "Recovery",
  REST: "Istirahat",
};
type Result = {
  id: string;
  cluster: 0 | 1;
  frequency: number;
  reason: string;
  days: PlanDay[];
  features: Record<string, number>;
};

export default function RecommendationPage() {
  const router = useRouter();
  const [rows, setRows] = useState<FormRow[]>([newRow()]);
  const [goal, setGoal] = useState<Goal>("AEROBIC");
  const [recoveryReady, setRecoveryReady] = useState(true);
  const [warning, setWarning] = useState(false);
  const [available, setAvailable] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const setField = (id: string, key: keyof FormRow, value: string) =>
    setRows((v) => v.map((r) => (r.id === id ? { ...r, [key]: value } : r)));
  const toggleDay = (day: number) =>
    setAvailable((v) =>
      v.includes(day) ? v.filter((d) => d !== day) : [...v, day].sort(),
    );

  function prepareWithBirthDate(profileBirthDate: string): ActivityRow[] {
    const parsed = rows
      .map((r, index) => {
        if (!r.startTime)
          throw new Error(`Tanggal aktivitas ${index + 1} wajib diisi.`);
        const start = new Date(r.startTime);
        const distance = Number(r.distance),
          duration = Number(r.duration);
        if (Number.isNaN(start.getTime()) || start.getTime() > Date.now())
          throw new Error(
            `Tanggal aktivitas ${index + 1} tidak valid atau berada di masa depan.`,
          );
        if (
          !r.distance ||
          !Number.isFinite(distance) ||
          distance <= 0 ||
          !r.duration ||
          !Number.isFinite(duration) ||
          duration <= 0
        )
          throw new Error(
            `Jarak dan durasi aktivitas ${index + 1} harus positif.`,
          );
        const age = ageOnDate(profileBirthDate, r.startTime);
        if (!Number.isInteger(age) || age < 18 || age > 90)
          throw new Error(
            "Versi prototipe ini ditujukan untuk pengguna usia 18–90 tahun.",
          );
        const average = Number(r.averageHr),
          peak = Number(r.peakHr);
        if (
          !r.averageHr ||
          !r.peakHr ||
          !Number.isFinite(average) ||
          !Number.isFinite(peak) ||
          average < 35 ||
          average > 240 ||
          peak < 35 ||
          peak > 240 ||
          peak < average
        )
          throw new Error(
            `Average HR / Maximum HR sesi ${index + 1} tidak valid.`,
          );
        if (!Number.isInteger(r.rpe) || r.rpe < 1 || r.rpe > 10)
          throw new Error(`RPE sesi ${index + 1} harus antara 1–10.`);
        return {
          start_time: start.toISOString(),
          distance_km: distance,
          duration_min: duration,
          pace_min_per_km: duration / distance,
          average_hr: average,
          peak_hr: peak,
          rpe: r.rpe,
          age_years: age,
        };
      })
      .sort((x, y) => Date.parse(x.start_time) - Date.parse(y.start_time));
    if (new Set(parsed.map((x) => x.start_time)).size !== parsed.length)
      throw new Error("Ada dua sesi input dengan waktu identik.");
    return parsed;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw new Error("Silakan login kembali.");
      const userId = auth.user.id;
      const { data: profile, error: profileError } = await supabase
        .from("users")
        .select("birth_date")
        .eq("user_id", userId)
        .single();
      if (profileError || !profile?.birth_date)
        throw new Error("Tanggal lahir tidak ditemukan di profil.");
      const prepared = prepareWithBirthDate(profile.birth_date);
      const last = prepared[prepared.length - 1];
      const cutoff = new Date(
        Date.parse(last.start_time) - 7 * 86400000,
      ).toISOString();
      // Duplicate guard against existing database records.
      const { data: duplicate, error: duplicateError } = await supabase
        .from("running_activity")
        .select("activity_id,start_time")
        .eq("user_id", userId)
        .in(
          "start_time",
          prepared.map((r) => r.start_time),
        );
      if (duplicateError) throw duplicateError;
      if (duplicate?.length)
        throw new Error(
          "Sesi dengan waktu yang sama sudah tersimpan. Jangan input ulang.",
        );
      // Read persisted history BEFORE insertion; include outside-7d predecessor for rest_hours.
      const { data: historyRaw, error: histError } = await supabase
        .from("running_activity")
        .select(
          "activity_id,start_time,duration_min,distance_km,pace_min_per_km,average_hr,peak_hr,rpe,age_years",
        )
        .eq("user_id", userId)
        .gte("start_time", cutoff)
        .lt("start_time", last.start_time)
        .order("start_time", { ascending: true })
        .limit(1000);
      if (histError) throw histError;
      const { data: older, error: olderError } = await supabase
        .from("running_activity")
        .select(
          "activity_id,start_time,duration_min,distance_km,pace_min_per_km,average_hr,peak_hr,rpe,age_years",
        )
        .eq("user_id", userId)
        .lt("start_time", last.start_time)
        .order("start_time", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (olderError) throw olderError;
      const asActivity = (x: any): ActivityRow => ({
        activity_id: x.activity_id,
        start_time: x.start_time,
        duration_min: Number(x.duration_min),
        distance_km: Number(x.distance_km),
        pace_min_per_km: Number(x.pace_min_per_km),
        average_hr: Number(x.average_hr),
        peak_hr: Number(x.peak_hr),
        rpe: x.rpe == null ? NaN : Number(x.rpe),
        age_years:
          x.age_years == null
            ? ageOnDate(profile.birth_date, x.start_time)
            : Number(x.age_years),
      });
      const fromDb = (historyRaw || []).map(asActivity);
      const beforeLast = [
        ...fromDb,
        ...prepared.filter(
          (x) => Date.parse(x.start_time) < Date.parse(last.start_time),
        ),
      ].sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
      const previous =
        beforeLast[beforeLast.length - 1] || (older ? asActivity(older) : null);
      // Halt if required history is missing; do not persist unclassifiable input.
      const features = buildFeatures(beforeLast, last, previous);
      const prediction = predictCluster(features);
      const plan = makePlan({
        cluster: prediction.clusterLabel,
        goal,
        recentWeeklyFrequency: features.runs_last_7d + 1,
        recoveryReady,
        hasWarningSymptoms: warning,
        availableDays: available,
      });
      if (plan.requiresReview || plan.frequency < 1)
        throw new Error(plan.reason);
      // Persist activities only AFTER successful feature extraction/model validation.
      const { data: inserted, error: activityError } = await supabase
        .from("running_activity")
        .insert(
          prepared.map((r) => ({
            user_id: userId,
            start_time: r.start_time,
            duration_min: r.duration_min,
            distance_km: r.distance_km,
            pace_min_per_km: Number(r.pace_min_per_km.toFixed(4)),
            average_hr: r.average_hr,
            peak_hr: r.peak_hr,
            rpe: r.rpe,
            age_years: r.age_years,
          })),
        )
        .select("activity_id,start_time");
      if (activityError) throw activityError;
      const { data: recommendation, error: recError } = await supabase
        .from("recommendation")
        .insert({
          user_id: userId,
          cluster_label: prediction.clusterLabel,
          // Keep legacy column for screens that still read it.
          selected_intensity:
            goal === "RECOVERY"
              ? "rendah"
              : goal === "AEROBIC"
                ? "sedang"
                : "tinggi",
          recommended_frequency_per_week: plan.frequency,
          training_goal: goal,
          model_version: prediction.modelVersion,
          model_features: features,
          training_plan: plan.days,
          recommendation_reason: plan.reason,
        })
        .select("recommendation_id")
        .single();
      if (recError) throw recError;
      const linked = [
        ...fromDb.map((x) => x.activity_id),
        ...(inserted || []).map((x) => x.activity_id),
      ].filter(Boolean);
      if (linked.length) {
        const { error: linkError } = await supabase
          .from("recommendation_activity")
          .insert(
            [...new Set(linked)].map((activity_id) => ({
              recommendation_id: recommendation.recommendation_id,
              activity_id,
            })),
          );
        if (linkError)
          console.warn(
            "Recommendation saved, but linking activities failed:",
            linkError,
          );
      }
      setResult({
        id: recommendation.recommendation_id,
        cluster: prediction.clusterLabel,
        frequency: plan.frequency,
        reason: plan.reason,
        days: plan.days,
        features,
      });
    } catch (err) {
      console.error(err);
      setError(
        err instanceof Error ? err.message : "Gagal membuat rekomendasi.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Rekomendasi Latihan"
      />
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">
          {error}
        </div>
      )}
      {result ? (
        <section className="space-y-5 rounded-2xl border bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold">Hasil rekomendasi</h2>
          <p>
            {" "}
            {result.cluster === 0
              ? "Volume tinggi"
              : "Volume rendah"}
          </p>
          <p className="text-3xl font-bold text-emerald-700">
            {result.frequency} sesi / minggu
          </p>
          <p className="text-sm text-slate-600">{result.reason}</p>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-7">
            {result.days.map((d) => (
              <div
                key={d.dayIndex}
                className={`rounded-xl border p-3 text-center text-xs ${d.type === "REST" ? "bg-slate-50" : "bg-emerald-50"}`}
              >
                <b>{dayNames[d.dayIndex]}</b>
                <p className="mt-2">{typeNames[d.type]}</p>
                <p>{d.minutes ? `${d.minutes} menit` : "—"}</p>
              </div>
            ))}
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => router.push("/tracking")}
              className="rounded-xl bg-emerald-600 px-5 py-3 text-white"
            >
              Lihat Tracking
            </button>
            <button
              onClick={() => setResult(null)}
              className="rounded-xl border px-5 py-3"
            >
              Buat Lagi
            </button>
          </div>
        </section>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          <section className="rounded-2xl border bg-white p-6">
            <h2 className="font-semibold">Riwayat sesi lari</h2>
            <p className="mt-2 text-xs text-slate-500">
              Masukkan waktu, jarak, durasi, Average HR, Maximum HR, dan RPE
              1–10.
            </p>
            {rows.map((r, i) => (
              <div key={r.id} className="mt-4 rounded-xl border p-4">
                <div className="mb-3 flex justify-between">
                  <b>Sesi {i + 1}</b>
                  {rows.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setRows((v) => v.filter((x) => x.id !== r.id))
                      }
                      className="text-red-600"
                    >
                      Hapus
                    </button>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {(
                    [
                      ["startTime", "Tanggal & waktu", "datetime-local"],
                      ["distance", "Jarak (km)", "number"],
                      ["duration", "Durasi (menit)", "number"],
                    ] as const
                  ).map(([key, label, type]) => (
                    <label key={key} className="text-sm">
                      {label}
                      <input
                        type={type}
                        required
                        min={type === "number" ? 0 : undefined}
                        step={key === "distance" ? "0.01" : "1"}
                        value={r[key]}
                        onChange={(e) => setField(r.id, key, e.target.value)}
                        className="mt-1 w-full rounded-lg border p-3"
                      />
                    </label>
                  ))}
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      ["averageHr", "Average HR (bpm)"],
                      ["peakHr", "Maximum HR (bpm)"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="text-sm">
                      {label}
                      <input
                        type="number"
                        required
                        min={35}
                        max={240}
                        step="1"
                        value={r[key]}
                        onChange={(e) => setField(r.id, key, e.target.value)}
                        className="mt-1 w-full rounded-lg border p-3"
                      />
                    </label>
                  ))}
                </div>
                <label className="mt-4 block text-sm font-medium">
                  Seberapa berat latihan yang kamu rasakan? (RPE)
                  <div className="mt-2 flex items-center gap-3">
                    <input
                      className="w-full accent-emerald-600"
                      type="range"
                      min={1}
                      max={10}
                      step={1}
                      value={r.rpe}
                      onChange={(e) =>
                        setRows((v) =>
                          v.map((row) =>
                            row.id === r.id
                              ? { ...row, rpe: Number(e.target.value) }
                              : row,
                          ),
                        )
                      }
                    />
                    <strong className="min-w-12 text-center text-emerald-700">
                      {r.rpe}/10
                    </strong>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {r.rpe <= 2
                      ? "Sangat ringan"
                      : r.rpe <= 4
                        ? "Ringan (masih nyaman berbicara)"
                        : r.rpe <= 6
                          ? "Sedang (mulai menantang)"
                          : r.rpe <= 8
                            ? "Berat (sulit berbicara panjang)"
                            : "Sangat berat (mendekati maksimal)"}
                  </p>
                </label>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setRows((v) => [...v, newRow()])}
              className="mt-4 rounded-xl border px-4 py-2"
            >
              + Tambah Sesi
            </button>
          </section>
          <section className="rounded-2xl border bg-white p-6">
            <h2 className="font-semibold">Fokus latihan yang diinginkan</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {goals.map((g) => (
                <button
                  type="button"
                  key={g.value}
                  onClick={() => setGoal(g.value)}
                  className={`rounded-xl border p-4 text-left ${goal === g.value ? "border-emerald-600 bg-emerald-50" : "border-slate-200"}`}
                >
                  <b>{g.label}</b>
                  <p className="mt-1 text-xs text-slate-500">{g.detail}</p>
                </button>
              ))}
            </div>
          </section>
          <section className="rounded-2xl border bg-white p-6">
            <h2 className="font-semibold">Penyesuaian jadwal</h2>
            <label className="mt-3 flex items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={recoveryReady}
                onChange={(e) => setRecoveryReady(e.target.checked)}
              />{" "}
              Pemulihan terasa memadai
            </label>
            <label className="mt-3 flex items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={warning}
                onChange={(e) => setWarning(e.target.checked)}
              />{" "}
              Ada nyeri/cedera atau gejala yang mengkhawatirkan
            </label>
            <p className="mt-4 text-sm">Hari yang tersedia untuk lari:</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {dayNames.map((d, i) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => toggleDay(i)}
                  className={`rounded-lg border px-3 py-2 text-sm ${available.includes(i) ? "border-emerald-600 bg-emerald-50" : "bg-slate-50"}`}
                >
                  {d}
                </button>
              ))}
            </div>
          </section>
          <button
            disabled={loading}
            className="w-full rounded-xl bg-emerald-600 p-4 font-semibold text-white disabled:opacity-50"
          >
            {loading ? "Memproses..." : "Buat Rekomendasi & Jadwal"}
          </button>
        </form>
      )}
    </div>
  );
}
