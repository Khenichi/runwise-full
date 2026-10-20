"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import PageHeader from "@/components/PageHeader";
import { supabase } from "@/lib/supabase";
import type { Goal, PlanDay } from "@/lib/runwise-engine";

type Recommendation = {
  recommendation_id: string;
  recommended_frequency_per_week: number;
  cluster_label: number;
  training_goal: Goal | null;
  training_plan: PlanDay[] | null;
  recommendation_reason: string | null;
  created_at: string;
};
type Activity = {
  activity_id: string;
  start_time: string;
  duration_min: number;
  distance_km: number;
  pace_min_per_km: number;
  average_hr: number;
  peak_hr: number;
  rpe: number | null;
};
type Form = {
  startTime: string;
  distance: string;
  duration: string;
  averageHr: string;
  peakHr: string;
  rpe: number;
};
const empty = (): Form => ({
  startTime: "",
  distance: "",
  duration: "",
  averageHr: "",
  peakHr: "",
  rpe: 5,
});
const names = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const types: Record<string, string> = {
  EASY: "Easy Run",
  LONG_EASY: "Long Easy",
  TEMPO: "Tempo",
  INTERVAL: "Interval",
  RECOVERY: "Recovery",
  REST: "Istirahat",
};
function startDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function monday(d: Date) {
  const x = startDay(d);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
function sameDate(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}
function fmt(d: Date) {
  return d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function TrackingPage() {
  const [rec, setRec] = useState<Recommendation | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [weekStart, setWeekStart] = useState<Date | null>(null);
  const [effectiveStart, setEffectiveStart] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<Form>(empty());

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw new Error("Silakan login kembali.");
      const { data: r, error: recError } = await supabase
        .from("recommendation")
        .select(
          "recommendation_id,recommended_frequency_per_week,cluster_label,training_goal,training_plan,recommendation_reason,created_at",
        )
        .eq("user_id", auth.user.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (recError) throw recError;
      if (!r) {
        setRec(null);
        setActivities([]);
        setWeekStart(null);
        return;
      }
      const recommendation = r as Recommendation;
      const start = addDays(monday(new Date(recommendation.created_at)), 7);
      const today = startDay(new Date());
      const currentWeek = today >= start ? monday(today) : start;
      const end = addDays(currentWeek, 7);
      const { data: act, error: actError } = await supabase
        .from("running_activity")
        .select(
          "activity_id,start_time,duration_min,distance_km,pace_min_per_km,average_hr,peak_hr,rpe",
        )
        .eq("user_id", auth.user.id)
        .gte("start_time", currentWeek.toISOString())
        .lt("start_time", end.toISOString())
        .order("start_time", { ascending: true });
      if (actError) throw actError;
      setRec(recommendation);
      setActivities((act || []) as Activity[]);
      setEffectiveStart(start);
      setWeekStart(currentWeek);
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : "Gagal membaca data tracking.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      if (!rec || !effectiveStart) throw new Error("Belum ada rekomendasi.");
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw new Error("Silakan login kembali.");
      const date = new Date(form.startTime);
      const distance = Number(form.distance),
        duration = Number(form.duration);
      const average = Number(form.averageHr),
        peak = Number(form.peakHr);
      if (
        !form.averageHr ||
        !form.peakHr ||
        !Number.isFinite(average) ||
        !Number.isFinite(peak) ||
        average < 35 ||
        average > 240 ||
        peak < 35 ||
        peak > 240 ||
        peak < average
      )
        throw new Error("Average HR / Maximum HR tidak valid.");
      if (!Number.isInteger(form.rpe) || form.rpe < 1 || form.rpe > 10)
        throw new Error("RPE wajib 1–10.");
      if (
        !form.startTime ||
        Number.isNaN(date.getTime()) ||
        date.getTime() > Date.now()
      )
        throw new Error("Tanggal tidak valid.");
      if (date < effectiveStart)
        throw new Error(`Tracking mulai ${fmt(effectiveStart)}.`);
      if (!form.distance || !form.duration || distance <= 0 || duration <= 0)
        throw new Error("Jarak dan durasi harus positif.");

      const { data: duplicate, error: dupError } = await supabase
        .from("running_activity")
        .select("activity_id")
        .eq("user_id", auth.user.id)
        .eq("start_time", date.toISOString())
        .limit(1);
      if (dupError) throw dupError;
      if (duplicate?.length)
        throw new Error("Aktivitas pada waktu tersebut sudah tercatat.");
      const { error: insertError } = await supabase
        .from("running_activity")
        .insert({
          user_id: auth.user.id,
          start_time: date.toISOString(),
          duration_min: duration,
          distance_km: distance,
          pace_min_per_km: Number((duration / distance).toFixed(4)),
          average_hr: average,
          peak_hr: peak,
          rpe: form.rpe,
        });
      if (insertError) throw insertError;
      setForm(empty());
      setShowForm(false);
      await reload();
      setNotice("Aktivitas berhasil disimpan.");
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : "Gagal menyimpan aktivitas.");
    } finally {
      setSaving(false);
    }
  }

  if (loading)
    return <div className="mx-auto max-w-6xl p-5">Memuat tracking...</div>;
  if (!rec)
    return (
      <div className="mx-auto max-w-6xl space-y-4">
        <PageHeader
          title="Tracking Latihan"
          description="Pantau rencana latihan mingguan."
        />
        {error && (
          <p className="rounded-xl bg-red-50 p-4 text-red-700">{error}</p>
        )}
        <div className="rounded-xl border p-6">
          Belum ada rekomendasi yang dapat ditampilkan.
        </div>
      </div>
    );
  const plan = Array.isArray(rec.training_plan) ? rec.training_plan : [];
  const target = Number(rec.recommended_frequency_per_week) || 0;
  const started = effectiveStart
    ? startDay(new Date()) >= effectiveStart
    : false;
  const actual = activities.length;
  const completion = target ? Math.min(100, (actual / target) * 100) : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <PageHeader
        title="Tracking Latihan"
        description="Jadwal tiap hari sesuai fokus latihan yang dipilih."
      />
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-emerald-50 p-4 text-emerald-700">
          {notice}
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl bg-emerald-600 p-6 text-white">
          <p className="text-emerald-100">
            {started ? "Target minggu ini" : "Target mulai minggu depan"}
          </p>
          <p className="mt-2 text-4xl font-bold">{target} sesi / minggu</p>
          <p className="mt-2">
            Cluster {rec.cluster_label} ·{" "}
            {rec.training_goal || "Rekomendasi lama"}
          </p>
          <p className="mt-3 text-sm">
            {started
              ? `${actual} sesi aktual · ${Math.max(0, target - actual)} tersisa`
              : `Mulai ${fmt(effectiveStart!)}`}
          </p>
          <div className="mt-4 h-2 rounded-full bg-emerald-800">
            <div
              className="h-full rounded-full bg-white"
              style={{ width: `${started ? completion : 0}%` }}
            />
          </div>
        </section>
        <section className="rounded-2xl border bg-white p-6">
          <h2 className="font-semibold">Alasan rencana</h2>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            {rec.recommendation_reason ||
              "Rekomendasi dibuat dengan aturan sistem lama."}
          </p>
        </section>
      </div>
      <section className="rounded-2xl border bg-white p-6">
        <div className="flex flex-wrap justify-between gap-3">
          <div>
            <h2 className="font-semibold">Jadwal latihan mingguan</h2>
            <p className="text-xs text-slate-500">
              {weekStart && `${fmt(weekStart)} – ${fmt(addDays(weekStart, 6))}`}
            </p>
          </div>
          {started && (
            <button
              onClick={() => setShowForm(true)}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm text-white"
            >
              + Catat Aktivitas
            </button>
          )}
        </div>
        {!plan.length && (
          <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm">
            Rekomendasi ini dibuat dengan database/model lama dan belum
            mempunyai jenis sesi harian. Buat rekomendasi baru agar jadwal
            lengkap muncul.
          </p>
        )}
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {Array.from({ length: 7 }, (_, i) => {
            const date = addDays(weekStart || new Date(), i);
            const scheduled = plan.find((p) => p.dayIndex === i);
            const completed = activities.filter((a) =>
              sameDate(new Date(a.start_time), date),
            );
            return (
              <div
                key={i}
                className={`rounded-xl border p-3 text-center ${scheduled?.type && scheduled.type !== "REST" ? "border-emerald-200 bg-emerald-50" : "bg-slate-50"}`}
              >
                <div className="text-xs font-semibold text-slate-500">
                  {names[i]}
                </div>
                <div className="my-2 text-xl font-bold">{date.getDate()}</div>
                <div className="text-xs font-medium">
                  {scheduled ? types[scheduled.type] : "—"}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {scheduled?.minutes ? `${scheduled.minutes} menit` : "—"}
                </div>
                {completed.length > 0 && (
                  <div className="mt-2 text-xs font-semibold text-emerald-700">
                    ✓ {completed.length} selesai
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <section className="rounded-2xl border bg-white p-6">
        <h2 className="font-semibold">Aktivitas aktual minggu ini</h2>
        {activities.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">Belum ada aktivitas.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {activities.map((a) => (
              <div
                key={a.activity_id}
                className="flex flex-wrap justify-between rounded-xl border p-4 text-sm"
              >
                <span>{new Date(a.start_time).toLocaleString("id-ID")}</span>
                <span>
                  {a.distance_km} km · {a.duration_min} menit · HR{" "}
                  {a.average_hr} bpm
                </span>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500">
          Sesi aktual tetap tercatat walaupun dilakukan di luar hari rencana.
          Progress dihitung sebagai jumlah sesi, bukan jumlah hari.
        </p>
      </section>
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={save}
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex justify-between">
              <h2 className="text-lg font-semibold">Catat Aktivitas Lari</h2>
              <button type="button" onClick={() => setShowForm(false)}>
                Tutup
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {(
                [
                  ["startTime", "Tanggal dan waktu", "datetime-local"],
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
                    value={form[key]}
                    onChange={(e) =>
                      setForm((v) => ({ ...v, [key]: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border p-3"
                  />
                </label>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {(
                [
                  ["averageHr", "Average HR (bpm)"],
                  ["peakHr", "Maximum HR (bpm)"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="text-sm">
                  {label}
                  <input
                    required
                    type="number"
                    min={35}
                    max={240}
                    value={form[key]}
                    onChange={(e) =>
                      setForm((v) => ({ ...v, [key]: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border p-3"
                  />
                </label>
              ))}
            </div>
            <label className="mt-4 block text-sm">
              RPE – tingkat kesulitan yang dirasakan
              <div className="mt-2 flex items-center gap-3">
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={form.rpe}
                  onChange={(e) =>
                    setForm((v) => ({ ...v, rpe: Number(e.target.value) }))
                  }
                  className="w-full accent-emerald-600"
                />
                <strong>{form.rpe}/10</strong>
              </div>
              <p className="text-xs text-slate-500">
                {form.rpe <= 2
                  ? "Sangat ringan"
                  : form.rpe <= 4
                    ? "Ringan"
                    : form.rpe <= 6
                      ? "Sedang"
                      : form.rpe <= 8
                        ? "Berat"
                        : "Sangat berat"}
              </p>
            </label>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg border px-4 py-2"
              >
                Batal
              </button>
              <button
                disabled={saving}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-white disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "Simpan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
