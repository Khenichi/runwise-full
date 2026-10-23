"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Footprints,
  Gauge,
  HeartPulse,
  Info,
  Loader2,
  Minus,
  Plus,
  Route,
  Target,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import PageHeader from "@/components/PageHeader";
import { supabase } from "@/lib/supabase";
import type { Goal, PlanDay } from "@/lib/runwise-engine";

// =====================================================
// TYPES
// =====================================================

type Recommendation = {
  recommendation_id: string;
  recommended_frequency_per_week: number;
  cluster_label: number;
  training_goal: Goal | null;
  training_plan: PlanDay[] | null;
  recommendation_reason: string | null;
  created_at: string;
};

type ActivityRow = {
  activity_id: string;
  start_time: string;
  duration_min: number;
  distance_km: number;
  pace_min_per_km: number;
  average_hr: number;
  peak_hr: number;
  rpe: number | null;
};

type ActivityForm = {
  startTime: string;
  distance: string;
  duration: string;
  averageHr: string;
  peakHr: string;
  rpe: number;
};

const DAYS = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

const SHORT_DAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

const TRAINING_TYPES: Record<string, string> = {
  EASY: "Easy Run",
  LONG_EASY: "Long Easy",
  TEMPO: "Tempo Run",
  INTERVAL: "Interval",
  RECOVERY: "Recovery Run",
  REST: "Istirahat",
};

const GOAL_NAMES: Record<string, string> = {
  AEROBIC: "Aerobic Base",
  TEMPO: "Tempo / Threshold",
  INTERVAL: "Interval / Speed",
  RECOVERY: "Recovery / Easy",
};

// =====================================================
// HELPERS
// =====================================================

function startOfDay(date: Date) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

function startOfWeek(date: Date) {
  const result = startOfDay(date);
  result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
  return result;
}

function addDays(date: Date, amount: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

function sameDate(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatDate(date: Date) {
  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatLongDate(date: Date) {
  return date.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatTime(date: Date) {
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function toLocalInput(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");

  return (
    `${date.getFullYear()}-` +
    `${pad(date.getMonth() + 1)}-` +
    `${pad(date.getDate())}T` +
    `${pad(date.getHours())}:` +
    `${pad(date.getMinutes())}`
  );
}

function formatPace(distance: number, duration: number) {
  if (
    !Number.isFinite(distance) ||
    !Number.isFinite(duration) ||
    distance <= 0 ||
    duration <= 0
  ) {
    return "—";
  }

  const seconds = Math.round((duration / distance) * 60);

  return (
    `${Math.floor(seconds / 60)}:` + `${String(seconds % 60).padStart(2, "0")}`
  );
}

function rpeLabel(value: number) {
  if (value <= 2) return "Sangat ringan";
  if (value <= 4) return "Ringan";
  if (value <= 6) return "Sedang";
  if (value <= 8) return "Berat";
  return "Sangat berat";
}

function makeEmptyForm(date = new Date()): ActivityForm {
  return {
    startTime: toLocalInput(date),
    distance: "",
    duration: "",
    averageHr: "",
    peakHr: "",
    rpe: 5,
  };
}

// =====================================================
// REUSABLE PANEL
// =====================================================

function Panel({
  title,
  description,
  icon: Icon,
  action,
  children,
}: {
  title: string;
  description?: string;
  icon: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <Icon size={20} />
          </div>

          <div>
            <h2 className="font-bold text-slate-900">{title}</h2>

            {description && (
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {description}
              </p>
            )}
          </div>
        </div>

        {action}
      </div>

      {children}
    </section>
  );
}

// =====================================================
// FORM INPUT
// =====================================================

function FormInput({
  label,
  value,
  onChange,
  type = "number",
  placeholder,
  min,
  max,
  step,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: string;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-2 block text-xs font-semibold text-slate-600">
        {label}
      </span>

      <input
        required
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        min={min}
        max={max}
        step={step}
        className="h-11 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/10"
      />
    </label>
  );
}

// =====================================================
// ACTIVITY MODAL
// =====================================================

function ActivityModal({
  form,
  saving,
  error,
  onChange,
  onSubmit,
  onClose,
}: {
  form: ActivityForm;
  saving: boolean;
  error: string;
  onChange: (value: ActivityForm) => void;
  onSubmit: (event: FormEvent) => void;
  onClose: () => void;
}) {
  const pace = formatPace(Number(form.distance), Number(form.duration));

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-5">
      <div
        className="absolute inset-0"
        onClick={() => {
          if (!saving) onClose();
        }}
      />

      <form
        onSubmit={onSubmit}
        role="dialog"
        aria-modal="true"
        aria-label="Catat hasil latihan"
        className="relative flex max-h-[100dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-h-[90dvh] sm:max-w-xl sm:rounded-2xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-5 py-5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <CheckCircle2 size={22} />
            </div>

            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Selesaikan Latihan
              </h2>

              <p className="mt-1 text-xs text-slate-500">
                Isi hasil latihan yang sudah dilakukan.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Tutup"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
          >
            <X size={20} />
          </button>
        </div>

        {/* Scrollable content */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700"
            >
              <AlertCircle size={16} className="shrink-0" />
              {error}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <FormInput
                label="Tanggal & Waktu Latihan"
                type="datetime-local"
                value={form.startTime}
                onChange={(value) =>
                  onChange({
                    ...form,
                    startTime: value,
                  })
                }
              />
            </div>

            <FormInput
              label="Jarak (km)"
              value={form.distance}
              onChange={(value) =>
                onChange({
                  ...form,
                  distance: value,
                })
              }
              placeholder="Contoh: 5.00"
              min={0.01}
              step="0.01"
            />

            <FormInput
              label="Durasi (menit)"
              value={form.duration}
              onChange={(value) =>
                onChange({
                  ...form,
                  duration: value,
                })
              }
              placeholder="Contoh: 30"
              min={1}
              step="1"
            />

            <FormInput
              label="Average HR (bpm)"
              value={form.averageHr}
              onChange={(value) =>
                onChange({
                  ...form,
                  averageHr: value,
                })
              }
              placeholder="Contoh: 145"
              min={35}
              max={240}
              step="1"
            />

            <FormInput
              label="Maximum HR (bpm)"
              value={form.peakHr}
              onChange={(value) =>
                onChange({
                  ...form,
                  peakHr: value,
                })
              }
              placeholder="Contoh: 170"
              min={35}
              max={240}
              step="1"
            />
          </div>

          {/* RPE */}
          <div className="rounded-xl bg-slate-50 p-4">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  Tingkat Usaha (RPE)
                </p>

                <p className="mt-1 text-xs text-slate-500">
                  Seberapa berat latihan terasa?
                </p>
              </div>

              <span className="rounded-lg bg-white px-3 py-2 text-sm font-bold text-emerald-700">
                {form.rpe}/10
              </span>
            </div>

            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={form.rpe}
              onChange={(event) =>
                onChange({
                  ...form,
                  rpe: Number(event.target.value),
                })
              }
              className="w-full accent-emerald-600"
            />

            <p className="mt-2 text-center text-xs font-medium text-slate-500">
              {rpeLabel(form.rpe)}
            </p>
          </div>

          {/* Pace */}
          <div className="flex items-center justify-between rounded-xl bg-emerald-50 p-4">
            <span className="flex items-center gap-2 text-sm font-medium text-emerald-800">
              <Gauge size={17} />
              Pace Otomatis
            </span>

            <span className="font-bold text-emerald-800">
              {pace === "—" ? pace : `${pace} /km`}
            </span>
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex shrink-0 gap-3 border-t border-slate-100 bg-white px-5 pt-4 sm:justify-end sm:px-6"
          style={{
            paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))",
          }}
        >
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="flex-1 rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600 disabled:opacity-50 sm:flex-none"
          >
            Batal
          </button>

          <button
            type="submit"
            disabled={saving}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 sm:flex-none"
          >
            {saving ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Menyimpan...
              </>
            ) : (
              <>
                <Check size={17} />
                Simpan & Selesaikan
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

// =====================================================
// MAIN PAGE
// =====================================================

export default function TrackingPage() {
  const router = useRouter();

  const [rec, setRec] = useState<Recommendation | null>(null);

  const [activities, setActivities] = useState<ActivityRow[]>([]);

  const [weekStart, setWeekStart] = useState<Date | null>(null);

  const [effectiveStart, setEffectiveStart] = useState<Date | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ActivityForm>(makeEmptyForm);

  const [now, setNow] = useState<Date | null>(null);

  // ===================================================
  // LOAD DATA
  // ===================================================

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();

      if (authError || !auth.user) {
        throw new Error("Silakan login kembali.");
      }

      const { data: recommendation, error: recError } = await supabase
        .from("recommendation")
        .select(
          "recommendation_id,recommended_frequency_per_week,cluster_label,training_goal,training_plan,recommendation_reason,created_at",
        )
        .eq("user_id", auth.user.id)
        .order("created_at", {
          ascending: false,
        })
        .limit(1)
        .maybeSingle();

      if (recError) throw recError;

      if (!recommendation) {
        setRec(null);
        setActivities([]);
        setWeekStart(null);
        setEffectiveStart(null);
        return;
      }

      const latest = recommendation as Recommendation;

      // Tracking begins next Monday.
      const start = addDays(startOfWeek(new Date(latest.created_at)), 7);

      const today = startOfDay(new Date());

      const currentWeek = today >= start ? startOfWeek(today) : start;

      const end = addDays(currentWeek, 7);

      const { data: activityData, error: activityError } = await supabase
        .from("running_activity")
        .select(
          "activity_id,start_time,duration_min,distance_km,pace_min_per_km,average_hr,peak_hr,rpe",
        )
        .eq("user_id", auth.user.id)
        .gte("start_time", currentWeek.toISOString())
        .lt("start_time", end.toISOString())
        .order("start_time", {
          ascending: true,
        });

      if (activityError) throw activityError;

      setRec(latest);
      setActivities((activityData || []) as ActivityRow[]);
      setWeekStart(currentWeek);
      setEffectiveStart(start);
      setNow(new Date());
    } catch (err) {
      console.error(err);

      setError(err instanceof Error ? err.message : "Gagal memuat tracking.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  // ===================================================
  // OPEN FORM FOR SELECTED DAY
  // ===================================================

  function openActivityForm(date?: Date) {
    const current = new Date();

    let selected = current;

    if (date && !sameDate(date, current)) {
      selected = new Date(date);
      selected.setHours(12, 0, 0, 0);
    }

    setForm(makeEmptyForm(selected));
    setFormError("");
    setNotice("");
    setShowForm(true);
  }

  // ===================================================
  // SAVE ACTIVITY
  // ===================================================

  async function save(event: FormEvent) {
    event.preventDefault();

    if (saving) return;

    setSaving(true);
    setFormError("");

    try {
      if (!rec || !effectiveStart || !weekStart) {
        throw new Error("Belum ada rekomendasi.");
      }

      const { data: auth, error: authError } = await supabase.auth.getUser();

      if (authError || !auth.user) {
        throw new Error("Silakan login kembali.");
      }

      const date = new Date(form.startTime);

      const distance = Number(form.distance);
      const duration = Number(form.duration);
      const average = Number(form.averageHr);
      const peak = Number(form.peakHr);

      if (
        !form.startTime ||
        Number.isNaN(date.getTime()) ||
        date.getTime() > Date.now()
      ) {
        throw new Error("Tanggal tidak valid atau berada di masa depan.");
      }

      if (date < effectiveStart) {
        throw new Error(`Tracking dimulai ${formatDate(effectiveStart)}.`);
      }

      const weekEnd = addDays(weekStart, 7);

      if (date < weekStart || date >= weekEnd) {
        throw new Error(
          "Pilih tanggal dalam minggu tracking yang sedang ditampilkan.",
        );
      }

      if (
        !form.distance ||
        !form.duration ||
        !Number.isFinite(distance) ||
        !Number.isFinite(duration) ||
        distance <= 0 ||
        duration <= 0
      ) {
        throw new Error("Jarak dan durasi harus lebih dari 0.");
      }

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
      ) {
        throw new Error("Average HR / Maximum HR tidak valid.");
      }

      if (!Number.isInteger(form.rpe) || form.rpe < 1 || form.rpe > 10) {
        throw new Error("RPE harus antara 1–10.");
      }

      // Prevent duplicate timestamps.
      const { data: duplicate, error: duplicateError } = await supabase
        .from("running_activity")
        .select("activity_id")
        .eq("user_id", auth.user.id)
        .eq("start_time", date.toISOString())
        .limit(1);

      if (duplicateError) {
        throw duplicateError;
      }

      if (duplicate?.length) {
        throw new Error("Aktivitas pada waktu tersebut sudah tercatat.");
      }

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

      setShowForm(false);
      setForm(makeEmptyForm());

      await reload();

      setNotice("Latihan berhasil dicatat.");
    } catch (err) {
      console.error(err);

      setFormError(
        err instanceof Error ? err.message : "Gagal menyimpan aktivitas.",
      );
    } finally {
      setSaving(false);
    }
  }

  // ===================================================
  // LOADING
  // ===================================================

  if (loading && !rec) {
    return (
      <div className="mx-auto max-w-6xl space-y-5">
        <PageHeader
          title="Tracking Latihan"
          description="Pantau riwayat aktivitas, perkembangan latihan, dan rekomendasi yang telah dibuat."
        />

        <div className="flex min-h-72 items-center justify-center rounded-2xl border bg-white">
          <div className="flex items-center gap-3 text-sm text-slate-500">
            <Loader2 size={20} className="animate-spin text-emerald-600" />
            Memuat tracking...
          </div>
        </div>
      </div>
    );
  }

  // ===================================================
  // EMPTY STATE
  // ===================================================

  if (!rec) {
    return (
      <div className="mx-auto max-w-6xl space-y-5">
        <PageHeader title="Tracking Latihan" />

        {error && (
          <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="flex min-h-80 flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CalendarDays size={30} />
          </div>

          <h2 className="mt-5 text-lg font-bold text-slate-900">
            Belum Ada Rencana Latihan
          </h2>

          <p className="mt-2 max-w-sm text-sm text-slate-500">
            Buat rekomendasi terlebih dahulu untuk mulai memantau latihan
            mingguan.
          </p>

          <button
            type="button"
            onClick={() => router.push("/recommendation")}
            className="mt-6 flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white"
          >
            Buat Rekomendasi
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
    );
  }

  // ===================================================
  // COMPUTED DATA
  // ===================================================

  const plan = Array.isArray(rec.training_plan) ? rec.training_plan : [];

  const target = Math.max(0, Number(rec.recommended_frequency_per_week) || 0);

  const today = now || new Date();

  const started = effectiveStart ? startOfDay(today) >= effectiveStart : false;

  const actual = activities.length;

  const remaining = Math.max(0, target - actual);

  const completion = target > 0 ? Math.min(100, (actual / target) * 100) : 0;

  const activeDays = new Set(
    activities.map((activity) => {
      const date = new Date(activity.start_time);

      return [date.getFullYear(), date.getMonth(), date.getDate()].join("-");
    }),
  ).size;

  const totalDistance = activities.reduce(
    (sum, activity) => sum + Number(activity.distance_km || 0),
    0,
  );

  const totalDuration = activities.reduce(
    (sum, activity) => sum + Number(activity.duration_min || 0),
    0,
  );

  const weekEnd = weekStart ? addDays(weekStart, 6) : null;

  const todayIndex = (today.getDay() + 6) % 7;

  const todayPlan = plan.find((day) => day.dayIndex === todayIndex);

  const todayActivities = activities.filter((activity) =>
    sameDate(new Date(activity.start_time), today),
  );

  const isTrainingToday =
    started &&
    weekStart !== null &&
    sameDate(startOfWeek(today), weekStart) &&
    todayPlan !== undefined &&
    todayPlan.type !== "REST";

  const todayDone = started && todayActivities.length > 0;

  // ===================================================
  // RENDER
  // ===================================================

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-12">
      <PageHeader
        title="Tracking Latihan"
        description="Pantau jadwal dan selesaikan latihanmu setiap hari."
      />

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <AlertCircle size={18} className="shrink-0" />
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700"
        >
          <CheckCircle2 size={18} />
          {notice}
        </div>
      )}

      {/* ==========================================
          WEEKLY PROGRESS
      ========================================== */}
      <section className="relative overflow-hidden rounded-2xl bg-slate-900 p-6 text-white sm:p-8">
        <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-emerald-500/10" />

        <div className="relative">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-300">
              WEEKLY PROGRESS
            </span>

            <span className="text-xs text-slate-300">
              {weekStart && weekEnd
                ? `${formatDate(weekStart)} – ${formatDate(weekEnd)}`
                : "—"}
            </span>
          </div>

          <div className="mt-6 flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="text-sm text-slate-300">
                {started ? "Sesi Latihan Selesai" : "Target Latihan Mendatang"}
              </p>

              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-5xl font-bold tabular-nums">
                  {started ? actual : 0}
                </span>

                <span className="text-lg text-slate-300">/ {target} sesi</span>
              </div>

              <p className="mt-3 text-sm text-slate-300">
                {!started
                  ? `Mulai ${formatDate(effectiveStart || today)}`
                  : remaining > 0
                    ? `${remaining} sesi lagi untuk mencapai target.`
                    : "Target mingguan sudah tercapai!"}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <span className="rounded-lg bg-white/10 px-3 py-2 text-xs text-slate-200">
                Cluster {rec.cluster_label}
              </span>

              <span className="rounded-lg bg-white/10 px-3 py-2 text-xs text-slate-200">
                {rec.training_goal
                  ? GOAL_NAMES[rec.training_goal] || rec.training_goal
                  : "Rekomendasi lama"}
              </span>
            </div>
          </div>

          <div className="mt-7">
            <div className="mb-2 flex justify-between text-xs">
              <span className="text-slate-300">Progress Mingguan</span>

              <span className="font-semibold">
                {started ? `${Math.round(completion)}%` : "Belum dimulai"}
              </span>
            </div>

            <div className="h-2.5 overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-500"
                style={{
                  width: `${started ? completion : 0}%`,
                }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* ==========================================
          COMPACT STATS
      ========================================== */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {[
          {
            label: "Hari Aktif",
            value: activeDays,
            unit: "hari",
            icon: CalendarDays,
          },
          {
            label: "Total Jarak",
            value: totalDistance.toFixed(1),
            unit: "km",
            icon: Route,
          },
          {
            label: "Total Durasi",
            value: Math.round(totalDuration),
            unit: "menit",
            icon: Clock3,
          },
        ].map((item) => {
          const Icon = item.icon;

          return (
            <div
              key={item.label}
              className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5"
            >
              <Icon size={19} className="mb-3 text-emerald-600" />

              <p className="text-[11px] text-slate-500 sm:text-xs">
                {item.label}
              </p>

              <div className="mt-2 flex flex-wrap items-baseline gap-1">
                <span className="text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
                  {item.value}
                </span>

                <span className="text-[10px] text-slate-500 sm:text-xs">
                  {item.unit}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* ==========================================
          TODAY CHECK-IN
      ========================================== */}
      <Panel
        title="Latihan Hari Ini"
        description={formatLongDate(today)}
        icon={Footprints}
        action={
          <span
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
              todayDone
                ? "bg-emerald-100 text-emerald-700"
                : isTrainingToday
                  ? "bg-amber-50 text-amber-700"
                  : "bg-slate-100 text-slate-600"
            }`}
          >
            {todayDone
              ? "Sudah Tercatat"
              : !started
                ? "Belum Dimulai"
                : isTrainingToday
                  ? "Terjadwal"
                  : "Tidak Terjadwal"}
          </span>
        }
      >
        <div className="flex flex-col gap-4 rounded-xl bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-center gap-4">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
                todayDone
                  ? "bg-emerald-600 text-white"
                  : "bg-white text-emerald-600"
              }`}
            >
              {todayDone ? <Check size={24} /> : <Activity size={24} />}
            </div>

            <div>
              <h3 className="font-bold text-slate-900">
                {!started
                  ? "Jadwal Belum Dimulai"
                  : todayDone
                    ? "Latihan Tercatat!"
                    : isTrainingToday
                      ? TRAINING_TYPES[todayPlan!.type] || todayPlan!.type
                      : "Tidak Ada Latihan Terjadwal"}
              </h3>

              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {!started
                  ? "Tracking akan aktif pada minggu yang dijadwalkan."
                  : todayDone
                    ? `${todayActivities.length} sesi sudah dicatat hari ini.`
                    : isTrainingToday
                      ? `${
                          todayPlan?.minutes || 0
                        } menit sesuai rencana latihan.`
                      : "Kamu bisa beristirahat atau mencatat latihan tambahan."}
              </p>
            </div>
          </div>

          {started && (
            <button
              type="button"
              onClick={() => openActivityForm()}
              className="flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700"
            >
              {todayDone ? (
                <>
                  <Plus size={17} />
                  Tambah Sesi
                </>
              ) : (
                <>
                  <CheckCircle2 size={17} />
                  {isTrainingToday ? "Selesaikan Latihan" : "Catat Aktivitas"}
                </>
              )}
            </button>
          )}
        </div>

        <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-slate-500">
          <Info size={14} className="mt-0.5 shrink-0" />
          Status selesai muncul otomatis setelah hasil latihan berhasil
          disimpan.
        </p>
      </Panel>

      {/* ==========================================
          WEEKLY CHECKLIST
      ========================================== */}
      <Panel
        title="Jadwal Mingguan"
        description={
          weekStart && weekEnd
            ? `${formatDate(weekStart)} – ${formatDate(weekEnd)}`
            : "Senin sampai Minggu"
        }
        icon={CalendarDays}
        action={
          <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700">
            {actual} sesi tercatat
          </span>
        }
      >
        {!plan.length && (
          <div className="mb-4 rounded-xl bg-amber-50 p-4 text-xs leading-relaxed text-amber-800">
            Rekomendasi ini belum mempunyai detail sesi harian. Buat rekomendasi
            baru untuk menampilkan jadwal lengkap.
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {Array.from({ length: 7 }, (_, index) => {
            const date = addDays(weekStart || today, index);

            const scheduled = plan.find((day) => day.dayIndex === index);

            const completed = activities.filter((activity) =>
              sameDate(new Date(activity.start_time), date),
            );

            const done = completed.length > 0;

            const training =
              scheduled !== undefined && scheduled.type !== "REST";

            const isToday = sameDate(date, today);

            const future = startOfDay(date) > startOfDay(today);

            const canRecord =
              started &&
              !future &&
              effectiveStart !== null &&
              date >= effectiveStart;

            return (
              <div
                key={index}
                className={`flex min-h-44 flex-col rounded-xl border p-3 transition ${
                  done
                    ? "border-emerald-300 bg-emerald-50"
                    : training
                      ? "border-emerald-100 bg-emerald-50/40"
                      : "border-slate-200 bg-slate-50"
                } ${isToday ? "ring-2 ring-emerald-500 ring-offset-1" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-500">
                      {SHORT_DAYS[index]}
                    </p>

                    <p className="mt-1 text-xl font-bold text-slate-900">
                      {date.getDate()}
                    </p>
                  </div>

                  <div
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                      done
                        ? "bg-emerald-600 text-white"
                        : "bg-white text-slate-300"
                    }`}
                  >
                    {done ? <Check size={14} /> : <Minus size={13} />}
                  </div>
                </div>

                <div className="mt-4 flex-1">
                  <p
                    className={`text-xs font-semibold ${
                      training ? "text-emerald-800" : "text-slate-500"
                    }`}
                  >
                    {scheduled
                      ? TRAINING_TYPES[scheduled.type] || scheduled.type
                      : "—"}
                  </p>

                  <p className="mt-1 text-[11px] text-slate-500">
                    {scheduled?.minutes ? `${scheduled.minutes} menit` : "—"}
                  </p>
                </div>

                <div className="mt-3 border-t border-slate-200/70 pt-3">
                  {done ? (
                    <p className="text-[11px] font-semibold text-emerald-700">
                      {completed.length} sesi tercatat
                    </p>
                  ) : canRecord ? (
                    <button
                      type="button"
                      onClick={() => openActivityForm(date)}
                      className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-900"
                    >
                      <Plus size={12} />
                      Catat hasil
                    </button>
                  ) : (
                    <p className="text-[11px] text-slate-400">
                      {future ? "Belum waktunya" : "Belum tercatat"}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap gap-4 border-t border-slate-100 pt-4 text-xs text-slate-500">
          <span className="flex items-center gap-2">
            <CheckCircle2 size={14} className="text-emerald-600" />
            Sesi tercatat
          </span>

          <span className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            Hari latihan
          </span>

          <span className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
            Istirahat
          </span>
        </div>
      </Panel>

      {/* ==========================================
          RECOMMENDATION REASON
      ========================================== */}
      <Panel
        title="Dasar Rekomendasi"
        description="Mengapa jadwal ini direkomendasikan."
        icon={Target}
      >
        <p className="text-sm leading-7 text-slate-600">
          {rec.recommendation_reason ||
            "Rekomendasi dibuat dengan aturan sistem sebelumnya."}
        </p>
      </Panel>

      {/* ==========================================
          RECORDED ACTIVITIES
      ========================================== */}
      <Panel
        title="Riwayat Latihan Minggu Ini"
        description="Hasil latihan yang sudah kamu catat."
        icon={Activity}
        action={
          <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
            {activities.length} sesi
          </span>
        }
      >
        {activities.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-8 text-center">
            <Footprints size={25} className="mx-auto text-slate-400" />

            <p className="mt-3 text-sm font-semibold text-slate-700">
              Belum Ada Latihan Tercatat
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Selesaikan latihan untuk mulai mengisi riwayat minggu ini.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {[...activities].reverse().map((activity) => {
              const date = new Date(activity.start_time);

              return (
                <div
                  key={activity.activity_id}
                  className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                      <CheckCircle2 size={19} />
                    </div>

                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {formatLongDate(date)}
                      </p>

                      <p className="mt-1 text-xs text-slate-500">
                        {formatTime(date)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-600">
                    <span className="font-semibold">
                      {Number(activity.distance_km).toFixed(2)} km
                    </span>

                    <span>{activity.duration_min} menit</span>

                    <span>HR {activity.average_hr} bpm</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-slate-500">
          <Info size={14} className="mt-0.5 shrink-0" />
          Latihan tambahan tetap dihitung sebagai sesi aktual. Tanda centang
          menunjukkan adanya aktivitas yang tercatat pada hari tersebut, bukan
          verifikasi bahwa jenis latihan persis sesuai rencana.
        </p>
      </Panel>

      {/* ==========================================
          MODAL
      ========================================== */}
      {showForm && (
        <ActivityModal
          form={form}
          saving={saving}
          error={formError}
          onChange={setForm}
          onSubmit={save}
          onClose={() => {
            if (saving) return;

            setShowForm(false);
            setFormError("");
            setForm(makeEmptyForm());
          }}
        />
      )}
    </div>
  );
}
