"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import PageHeader from "@/components/PageHeader";
import { supabase } from "@/lib/supabase";
import {
  Activity,
  CalendarCheck2,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  HeartPulse,
  Loader2,
  MapPin,
  Plus,
  Target,
  X,
} from "lucide-react";

type RecommendationData = {
  recommendation_id: string;
  recommended_frequency_per_week: number;
  created_at: string;
};

type RunningActivity = {
  activity_id: string;
  start_time: string;
  duration_min: number;
  distance_km: number;
  pace_min_per_km: number;
  average_hr: number;
  peak_hr: number;
  rpe: number;
};

type ActivityForm = {
  startTime: string;
  distance: string;
  duration: string;
  averageHr: string;
  peakHr: string;
  rpe: string;
};

type ScheduledDay = {
  date: Date;
  sessionNumber: number;
};

type TrackingData = {
  recommendation: RecommendationData;
  target: number;
  effectiveStart: Date;
  trackingStarted: boolean;
  currentWeekStart: Date | null;
  currentWeekEnd: Date | null;
  activities: RunningActivity[];
};

function startOfDay(date: Date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}
function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}
function getMonday(date: Date) {
  const d = startOfDay(date);
  const day = d.getDay();
  d.setDate(d.getDate() - (day === 0 ? 6 : day - 1));
  return d;
}
function getNextMonday(date: Date) {
  const monday = getMonday(date);
  return addDays(monday, 7);
}
function sameDay(a: Date, b: Date) {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}
function formatDate(date: Date) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}
function formatShort(date: Date) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
  }).format(date);
}
function formatTime(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
function calculatePace(duration: number, distance: number) {
  return distance > 0 ? duration / distance : 0;
}
function formatPace(pace: number) {
  if (!pace) return "-";
  const seconds = Math.round(pace * 60);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * Menyebarkan target secara merata di 7 hari.
 * 1x = Kamis
 * 2x = Selasa, Jumat
 * 3x = Senin, Rabu, Sabtu
 * 4x = Senin, Rabu, Jumat, Minggu
 * dst. Untuk target lain, posisi dihitung merata.
 *
 * Ini adalah SCHEDULING RULE UI, bukan output baru model clustering.
 */
function buildWeeklySchedule(
  weekStart: Date,
  frequency: number,
): ScheduledDay[] {
  const presets: Record<number, number[]> = {
    1: [3],
    2: [1, 4],
    3: [0, 2, 5],
    4: [0, 2, 4, 6],
    5: [0, 1, 3, 4, 6],
    6: [0, 1, 2, 3, 4, 5],
    7: [0, 1, 2, 3, 4, 5, 6],
  };

  const offsets =
    presets[frequency] ??
    Array.from({ length: Math.min(Math.max(frequency, 1), 7) }, (_, i, arr) =>
      Math.round((i * 6) / Math.max(arr.length - 1, 1)),
    );

  return offsets.map((offset, index) => ({
    date: addDays(weekStart, offset),
    sessionNumber: index + 1,
  }));
}

function emptyActivity(): ActivityForm {
  return {
    startTime: "",
    distance: "",
    duration: "",
    averageHr: "",
    peakHr: "",
    rpe: "",
  };
}

export default function TrackingPage() {
  const [data, setData] = useState<TrackingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ActivityForm>(emptyActivity());
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const getTrackingData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const { data: authData, error: authError } =
        await supabase.auth.getUser();
      if (authError || !authData.user)
        throw new Error("Session login tidak ditemukan.");
      const userId = authData.user.id;

      const { data: recommendation, error: recError } = await supabase
        .from("recommendation")
        .select("recommendation_id,recommended_frequency_per_week,created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (recError) throw recError;
      if (!recommendation) {
        setData(null);
        return;
      }

      const target = Number(recommendation.recommended_frequency_per_week);
      const effectiveStart = getNextMonday(new Date(recommendation.created_at));
      const today = startOfDay(new Date());
      const trackingStarted = today >= effectiveStart;
      const currentWeekStart = trackingStarted
        ? getMonday(today)
        : effectiveStart;
      const currentWeekEnd = addDays(currentWeekStart, 7);

      const { data: rows, error: activityError } = await supabase
        .from("running_activity")
        .select(
          "activity_id,start_time,duration_min,distance_km,pace_min_per_km,average_hr,peak_hr,rpe",
        )
        .eq("user_id", userId)
        .gte("start_time", currentWeekStart.toISOString())
        .lt("start_time", currentWeekEnd.toISOString())
        .order("start_time", { ascending: true });
      if (activityError) throw activityError;

      setData({
        recommendation: recommendation as RecommendationData,
        target,
        effectiveStart,
        trackingStarted,
        currentWeekStart,
        currentWeekEnd,
        activities: (rows || []).map((a) => ({
          ...a,
          duration_min: Number(a.duration_min),
          distance_km: Number(a.distance_km),
          pace_min_per_km: Number(a.pace_min_per_km),
          average_hr: Number(a.average_hr),
          peak_hr: Number(a.peak_hr),
          rpe: Number(a.rpe),
        })),
      });
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : "Gagal mengambil tracking.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    getTrackingData();
  }, [getTrackingData]);

  const schedule = useMemo(
    () =>
      data?.currentWeekStart
        ? buildWeeklySchedule(data.currentWeekStart, data.target)
        : [],
    [data],
  );

  const done = data?.activities.length ?? 0;
  const remaining = data ? Math.max(data.target - done, 0) : 0;
  const progress = data?.target ? Math.min((done / data.target) * 100, 100) : 0;

  async function saveActivity(e: FormEvent) {
    e.preventDefault();
    if (!data) return;

    try {
      setSaving(true);
      setError("");
      setMessage("");

      const { data: authData, error: authError } =
        await supabase.auth.getUser();
      if (authError || !authData.user)
        throw new Error("Session login tidak ditemukan.");

      const startTime = new Date(form.startTime);
      const distance = Number(form.distance);
      const duration = Number(form.duration);
      const averageHr = Number(form.averageHr);
      const peakHr = Number(form.peakHr);
      const rpe = Number(form.rpe);

      if (Number.isNaN(startTime.getTime()))
        throw new Error("Tanggal aktivitas tidak valid.");
      if (startTime < data.effectiveStart)
        throw new Error(
          `Aktivitas tracking baru dapat dicatat mulai ${formatDate(data.effectiveStart)}.`,
        );
      if (startTime.getTime() > Date.now())
        throw new Error("Aktivitas masa depan belum dapat ditandai selesai.");
      if (!Number.isFinite(distance) || distance <= 0)
        throw new Error("Jarak harus > 0 km.");
      if (!Number.isInteger(duration) || duration <= 0)
        throw new Error("Durasi harus berupa menit bulat > 0.");
      if (averageHr < 40 || averageHr > 250)
        throw new Error("Average HR harus 40–250 bpm.");
      if (peakHr < 40 || peakHr > 250 || peakHr < averageHr)
        throw new Error("Peak HR tidak valid.");
      if (!Number.isInteger(rpe) || rpe < 1 || rpe > 10)
        throw new Error("RPE harus 1–10.");

      const { error: insertError } = await supabase
        .from("running_activity")
        .insert({
          user_id: authData.user.id,
          start_time: startTime.toISOString(),
          duration_min: duration,
          distance_km: Number(distance.toFixed(2)),
          pace_min_per_km: Number(calculatePace(duration, distance).toFixed(2)),
          average_hr: Number(averageHr.toFixed(2)),
          peak_hr: Number(peakHr.toFixed(2)),
          rpe,
        });
      if (insertError) throw insertError;

      setForm(emptyActivity());
      setShowForm(false);
      setMessage("Aktivitas berhasil dicatat.");
      await getTrackingData();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan aktivitas.");
    } finally {
      setSaving(false);
    }
  }

  if (loading)
    return (
      <div className="mx-auto max-w-7xl text-sm text-slate-500">
        <Loader2 className="inline animate-spin" size={17} /> Memuat tracking...
      </div>
    );

  if (!data) {
    return (
      <div className="mx-auto max-w-7xl">
        <PageHeader
          title="Tracking Latihan"
          description="Pantau jadwal dan aktivitas latihan mingguan."
        />
        <EmptyState
          title="Belum ada rekomendasi"
          text="Buat rekomendasi terlebih dahulu agar RunWise dapat menyusun jadwal latihan mingguan."
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Tracking Latihan"
        description="Jadwal mingguan dibuat dari frekuensi rekomendasi dan disebarkan agar antar-sesi memiliki jeda."
      />

      {error && (
        <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">
          {message}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[.75fr_1.25fr]">
        <section className="rounded-2xl bg-emerald-600 p-7 text-white">
          <Target size={27} />
          <p className="mt-8 text-sm text-emerald-100">
            {data.trackingStarted ? "Target Minggu Ini" : "Target Minggu Depan"}
          </p>
          <div className="mt-1 flex items-end gap-2">
            <span className="text-5xl font-bold">{data.target}×</span>
            <span className="pb-1 text-sm text-emerald-100">per minggu</span>
          </div>
          <p className="mt-4 text-sm text-emerald-50">
            {data.trackingStarted
              ? `${done}/${data.target} sesi selesai · ${remaining} tersisa`
              : `Mulai ${formatDate(data.effectiveStart)}`}
          </p>
          <div className="mt-5 h-2 overflow-hidden rounded-full bg-emerald-900/20">
            <div
              className="h-full rounded-full bg-white"
              style={{ width: `${data.trackingStarted ? progress : 0}%` }}
            />
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2">
                <CalendarCheck2 size={20} className="text-emerald-600" />
                <h2 className="font-semibold text-slate-900">Jadwal Latihan</h2>
              </div>
              <p className="mt-1 text-sm text-slate-400">
                {formatShort(data.currentWeekStart!)} –{" "}
                {formatShort(addDays(data.currentWeekEnd!, -1))}
              </p>
            </div>
            {!data.trackingStarted && (
              <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                Minggu Depan
              </span>
            )}
          </div>

          <div className="mt-6 grid grid-cols-7 gap-2">
            {Array.from({ length: 7 }).map((_, index) => {
              const date = addDays(data.currentWeekStart!, index);
              const planned = schedule.find((s) => sameDay(s.date, date));
              const actual = data.activities.find((a) =>
                sameDay(new Date(a.start_time), date),
              );
              const isToday = sameDay(date, new Date());

              return (
                <div
                  key={date.toISOString()}
                  className={`min-h-28 rounded-xl border p-2 text-center ${planned ? "border-emerald-200 bg-emerald-50" : "border-slate-100 bg-slate-50/50"} ${isToday ? "ring-2 ring-blue-100" : ""}`}
                >
                  <p className="text-[10px] font-semibold uppercase text-slate-400">
                    {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"][index]}
                  </p>
                  <p className="mt-1 text-lg font-bold text-slate-800">
                    {date.getDate()}
                  </p>
                  {planned ? (
                    <div className="mt-3">
                      <span
                        className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full ${actual ? "bg-emerald-600 text-white" : "bg-white text-emerald-600"}`}
                      >
                        {actual ? <Check size={14} /> : <Activity size={14} />}
                      </span>
                      <p className="mt-1 text-[10px] font-medium text-emerald-700">
                        {actual ? "Selesai" : `Lari ${planned.sessionNumber}`}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-4 text-[10px] text-slate-300">Istirahat</p>
                  )}
                </div>
              );
            })}
          </div>

          <p className="mt-5 text-xs leading-5 text-slate-400">
            Hari latihan adalah pembagian jadwal dari target frekuensi, bukan
            prediksi hari spesifik dari model clustering. Aktivitas tetap dapat
            dicatat pada hari lain dan tetap dihitung sebagai progress minggu
            tersebut.
          </p>
        </section>
      </div>

      {data.trackingStarted && (
        <div className="mt-5 grid gap-5 xl:grid-cols-[1.2fr_.8fr]">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-semibold text-slate-900">
                  Aktivitas Minggu Ini
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Aktivitas aktual yang sudah dilakukan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(true)}
                className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <Plus size={16} /> Catat Aktivitas
              </button>
            </div>

            <div className="mt-5 space-y-3">
              {!data.activities.length ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-400">
                  Belum ada aktivitas yang dicatat minggu ini.
                </div>
              ) : (
                data.activities.map((a) => (
                  <div
                    key={a.activity_id}
                    className="rounded-xl border border-slate-100 p-4"
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row">
                      <div>
                        <p className="font-semibold text-slate-800">
                          {formatDate(new Date(a.start_time))}
                        </p>
                        <p className="mt-1 text-xs text-slate-400">
                          {formatTime(a.start_time)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-4 text-xs text-slate-500">
                        <span>
                          <b>{a.distance_km}</b> km
                        </span>
                        <span>
                          <b>{a.duration_min}</b> min
                        </span>
                        <span>
                          <b>{formatPace(a.pace_min_per_km)}</b> /km
                        </span>
                        <span>
                          <b>{a.average_hr}</b> avg HR
                        </span>
                        <span>
                          <b>{a.rpe}</b> RPE
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="font-semibold text-slate-900">Progress Mingguan</h2>
            <div className="mt-6 text-4xl font-bold text-slate-900">
              {done}/{data.target}
            </div>
            <p className="mt-2 text-sm text-slate-500">sesi latihan selesai</p>
            <div className="mt-5 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-emerald-500"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="mt-5 text-sm leading-6 text-slate-600">
              {remaining
                ? `Masih ada ${remaining} sesi untuk memenuhi target minggu ini.`
                : "Target frekuensi minggu ini sudah tercapai."}
            </p>
          </section>
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b px-6 py-5">
              <div>
                <h2 className="font-semibold">Catat Aktivitas Lari</h2>
                <p className="mt-1 text-xs text-slate-400">
                  Masukkan aktivitas yang benar-benar sudah dilakukan.
                </p>
              </div>
              <button type="button" onClick={() => setShowForm(false)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={saveActivity} className="p-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <InputField
                  label="Tanggal & Waktu"
                  icon={<CalendarDays size={16} />}
                >
                  <input
                    required
                    type="datetime-local"
                    className="tracking-input"
                    value={form.startTime}
                    onChange={(e) =>
                      setForm({ ...form, startTime: e.target.value })
                    }
                  />
                </InputField>
                <InputField label="Jarak (km)" icon={<MapPin size={16} />}>
                  <input
                    required
                    type="number"
                    min="0.1"
                    step="0.01"
                    className="tracking-input"
                    value={form.distance}
                    onChange={(e) =>
                      setForm({ ...form, distance: e.target.value })
                    }
                  />
                </InputField>
                <InputField label="Durasi (menit)" icon={<Clock3 size={16} />}>
                  <input
                    required
                    type="number"
                    min="1"
                    step="1"
                    className="tracking-input"
                    value={form.duration}
                    onChange={(e) =>
                      setForm({ ...form, duration: e.target.value })
                    }
                  />
                </InputField>
                <InputField label="Average HR" icon={<HeartPulse size={16} />}>
                  <input
                    required
                    type="number"
                    min="40"
                    max="250"
                    className="tracking-input"
                    value={form.averageHr}
                    onChange={(e) =>
                      setForm({ ...form, averageHr: e.target.value })
                    }
                  />
                </InputField>
                <InputField
                  label="Peak / Max HR"
                  icon={<HeartPulse size={16} />}
                >
                  <input
                    required
                    type="number"
                    min="40"
                    max="250"
                    className="tracking-input"
                    value={form.peakHr}
                    onChange={(e) =>
                      setForm({ ...form, peakHr: e.target.value })
                    }
                  />
                </InputField>
                <InputField label="RPE (1–10)" icon={<Activity size={16} />}>
                  <input
                    required
                    type="number"
                    min="1"
                    max="10"
                    step="1"
                    className="tracking-input"
                    value={form.rpe}
                    onChange={(e) => setForm({ ...form, rpe: e.target.value })}
                  />
                </InputField>
              </div>
              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-xl border px-4 py-2.5 text-sm"
                >
                  Batal
                </button>
                <button
                  disabled={saving}
                  className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {saving ? "Menyimpan..." : "Simpan Aktivitas"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <style jsx global>{`
        .tracking-input {
          width: 100%;
          border: 1px solid #e2e8f0;
          border-radius: 0.75rem;
          padding: 0.75rem 0.875rem;
          font-size: 0.875rem;
          outline: none;
        }
        .tracking-input:focus {
          border-color: #10b981;
          box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.08);
        }
      `}</style>
    </div>
  );
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-8">
      <Target size={24} className="text-emerald-600" />
      <h2 className="mt-4 font-semibold">{title}</h2>
      <p className="mt-2 text-sm text-slate-500">{text}</p>
    </div>
  );
}

function InputField({
  label,
  icon,
  children,
}: {
  label: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-600">
        <span className="text-slate-400">{icon}</span>
        {label}
      </div>
      {children}
    </label>
  );
}
