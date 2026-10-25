"use client";

import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Footprints,
  Gauge,
  HeartPulse,
  Info,
  Leaf,
  Loader2,
  Plus,
  RotateCcw,
  Target,
  Trash2,
  TrendingUp,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import PageHeader from "@/components/PageHeader";
import { supabase } from "@/lib/supabase";
import { buildFeatures, makePlan, predictCluster } from "@/lib/runwise-engine";
import type { ActivityRow, Goal, PlanDay } from "@/lib/runwise-engine";
import { ageOnDate } from "@/lib/hr-preprocessing";

// =====================================================
// TYPES
// =====================================================

type FormRow = {
  id: string;
  startTime: string;
  distance: string;
  duration: string;
  averageHr: string;
  peakHr: string;
  rpe: number;
};

type Result = {
  id: string;
  cluster: 0 | 1;
  frequency: number;
  reason: string;
  days: PlanDay[];
  features: Record<string, number>;
};

type GoalOption = {
  value: Goal;
  label: string;
  detail: string;
  icon: LucideIcon;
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

const goals: GoalOption[] = [
  {
    value: "AEROBIC",
    label: "Aerobic Base",
    detail: "Membangun daya tahan",
    icon: HeartPulse,
  },
  {
    value: "TEMPO",
    label: "Tempo / Threshold",
    detail: "Melatih kemampuan tempo",
    icon: TrendingUp,
  },
  {
    value: "INTERVAL",
    label: "Interval / Speed",
    detail: "Melatih kecepatan lari",
    icon: Zap,
  },
  {
    value: "RECOVERY",
    label: "Recovery / Easy",
    detail: "Latihan ringan dan pemulihan",
    icon: Leaf,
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

const shortDayNames = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

const typeNames: Record<string, string> = {
  EASY: "Easy Run",
  LONG_EASY: "Long Easy",
  TEMPO: "Tempo",
  INTERVAL: "Interval",
  RECOVERY: "Recovery",
  REST: "Istirahat",
};

// =====================================================
// HELPERS
// =====================================================

function getRpeLabel(rpe: number): string {
  if (rpe <= 2) return "Sangat ringan";
  if (rpe <= 4) return "Ringan";
  if (rpe <= 6) return "Sedang";
  if (rpe <= 8) return "Berat";
  return "Sangat berat";
}

function formatPace(distance: string, duration: string): string {
  const km = Number(distance);
  const minutes = Number(duration);

  if (
    !Number.isFinite(km) ||
    !Number.isFinite(minutes) ||
    km <= 0 ||
    minutes <= 0
  ) {
    return "—";
  }

  const seconds = Math.round((minutes / km) * 60);
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;

  return `${m}:${String(s).padStart(2, "0")} /km`;
}

// =====================================================
// REUSABLE COMPONENTS
// =====================================================

function SectionCard({
  number,
  title,
  description,
  icon: Icon,
  children,
}: {
  number: string;
  title: string;
  description: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-6 flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
          <Icon size={21} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center gap-2">
            <span className="text-[11px] font-semibold tracking-wide text-emerald-600">
              LANGKAH {number}
            </span>
          </div>

          <h2 className="text-base font-bold text-slate-900 sm:text-lg">
            {title}
          </h2>

          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            {description}
          </p>
        </div>
      </div>

      {children}
    </section>
  );
}

function FormInput({
  label,
  value,
  onChange,
  type = "number",
  placeholder,
  min,
  max,
  step,
  required = true,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: string;
  required?: boolean;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-2 block text-xs font-semibold text-slate-600">
        {label}
      </span>

      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        className="h-11 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/10"
      />
    </label>
  );
}

function StatusToggle({
  checked,
  onChange,
  title,
  description,
  icon: Icon,
  danger = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  title: string;
  description: string;
  icon: LucideIcon;
  danger?: boolean;
}) {
  return (
    <label
      className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition ${
        checked
          ? danger
            ? "border-amber-200 bg-amber-50"
            : "border-emerald-200 bg-emerald-50/60"
          : "border-slate-200 bg-white hover:bg-slate-50"
      }`}
    >
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
          checked
            ? danger
              ? "bg-amber-100 text-amber-700"
              : "bg-emerald-100 text-emerald-700"
            : "bg-slate-100 text-slate-500"
        }`}
      >
        <Icon size={19} />
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-slate-800">{title}</p>

        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          {description}
        </p>
      </div>

      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 shrink-0 accent-emerald-600"
      />
    </label>
  );
}

// =====================================================
// ACTIVITY FORM CARD
// =====================================================

function ActivityFormCard({
  row,
  index,
  canRemove,
  onRemove,
  onFieldChange,
  onRpeChange,
}: {
  row: FormRow;
  index: number;
  canRemove: boolean;
  onRemove: () => void;
  onFieldChange: (key: keyof FormRow, value: string) => void;
  onRpeChange: (value: number) => void;
}) {
  const pace = formatPace(row.distance, row.duration);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      {/* Session header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3.5 sm:px-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
            <Footprints size={18} />
          </div>

          <div>
            <p className="text-sm font-bold text-slate-900">
              Sesi Lari {String(index + 1).padStart(2, "0")}
            </p>

            <p className="text-[11px] text-slate-500">
              Detail aktivitas latihan
            </p>
          </div>
        </div>

        {canRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-red-600 transition hover:bg-red-50"
          >
            <Trash2 size={14} />
            Hapus
          </button>
        )}
      </div>

      <div className="space-y-5 p-4 sm:p-5">
        {/* Main metrics */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormInput
            label="Tanggal & Waktu"
            type="datetime-local"
            value={row.startTime}
            onChange={(value) => onFieldChange("startTime", value)}
          />

          <FormInput
            label="Jarak (km)"
            value={row.distance}
            onChange={(value) => onFieldChange("distance", value)}
            placeholder="Contoh: 5.00"
            min={0.01}
            step="0.01"
          />

          <FormInput
            label="Durasi (menit)"
            value={row.duration}
            onChange={(value) => onFieldChange("duration", value)}
            placeholder="Contoh: 30"
            min={1}
            step="1"
          />
        </div>

        {/* Heart rate */}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormInput
            label="Average HR (bpm)"
            value={row.averageHr}
            onChange={(value) => onFieldChange("averageHr", value)}
            placeholder="Contoh: 145"
            min={35}
            max={240}
            step="1"
          />

          <FormInput
            label="Maximum HR (bpm)"
            value={row.peakHr}
            onChange={(value) => onFieldChange("peakHr", value)}
            placeholder="Contoh: 170"
            min={35}
            max={240}
            step="1"
          />
        </div>

        {/* RPE */}
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-slate-800">
                Tingkat Usaha (RPE)
              </p>

              <p className="mt-1 text-xs text-slate-500">
                Seberapa berat latihan ini terasa?
              </p>
            </div>

            <div className="rounded-lg bg-white px-3 py-2 text-sm font-bold text-emerald-700 shadow-sm">
              {row.rpe}
              <span className="font-normal text-slate-400">/10</span>
            </div>
          </div>

          <input
            type="range"
            min={1}
            max={10}
            step={1}
            value={row.rpe}
            onChange={(event) => onRpeChange(Number(event.target.value))}
            className="w-full cursor-pointer accent-emerald-600"
          />

          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
            <span>Sangat ringan</span>
            <span className="font-medium text-slate-600">
              {getRpeLabel(row.rpe)}
            </span>
            <span>Sangat berat</span>
          </div>
        </div>

        {/* Automatic pace */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-100 bg-emerald-50/60 px-4 py-3">
          <div className="flex items-center gap-2 text-sm text-emerald-800">
            <Gauge size={17} />
            <span className="font-medium">Pace Otomatis</span>
          </div>

          <span className="text-base font-bold tabular-nums text-emerald-800">
            {pace}
          </span>
        </div>
      </div>
    </div>
  );
}

// =====================================================
// RESULT COMPONENT
// =====================================================

function RecommendationResult({
  result,
  onReset,
  onTracking,
}: {
  result: Result;
  onReset: () => void;
  onTracking: () => void;
}) {
  const trainingDays = result.days.filter((day) => day.type !== "REST").length;

  return (
    <div className="space-y-5">
      {/* Success heading */}
      <section className="relative overflow-hidden rounded-2xl bg-slate-900 p-6 text-white sm:p-8">
        <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-emerald-500/10" />

        <div className="relative">
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500 text-white">
            <CheckCircle2 size={25} />
          </div>

          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
            Rekomendasi Berhasil Dibuat
          </p>

          <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
            Jadwal Latihanmu Siap!
          </h2>

          <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-300">
            Rekomendasi disusun berdasarkan data aktivitas, fokus latihan, dan
            ketersediaan hari yang kamu pilih.
          </p>

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-white/10 p-4">
              <p className="text-xs text-slate-300">Frekuensi Latihan</p>

              <p className="mt-2 text-3xl font-bold">
                {result.frequency}
                <span className="ml-1 text-sm font-normal text-slate-300">
                  sesi/minggu
                </span>
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/10 p-4">
              <p className="text-xs text-slate-300">Hari Latihan</p>

              <p className="mt-2 text-3xl font-bold">
                {trainingDays}
                <span className="ml-1 text-sm font-normal text-slate-300">
                  hari
                </span>
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/10 p-4">
              <p className="text-xs text-slate-300">Kelompok Aktivitas</p>

              <p className="mt-2 text-xl font-bold">Cluster {result.cluster}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Reason */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-3 flex items-center gap-2">
          <Info size={19} className="text-emerald-600" />

          <h3 className="font-bold text-slate-900">Dasar Rekomendasi</h3>
        </div>

        <p className="text-sm leading-7 text-slate-600">{result.reason}</p>
      </section>

      {/* Weekly plan */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <CalendarDays size={20} />
          </div>

          <div>
            <h3 className="font-bold text-slate-900">
              Rencana Latihan Mingguan
            </h3>

            <p className="mt-1 text-xs text-slate-500">
              Pembagian sesi latihan dan hari istirahat
            </p>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
          {result.days.map((day) => {
            const isRest = day.type === "REST";

            return (
              <div
                key={day.dayIndex}
                className={`flex min-h-32 flex-col rounded-xl border p-3.5 ${
                  isRest
                    ? "border-slate-200 bg-slate-50"
                    : "border-emerald-200 bg-emerald-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    {dayNames[day.dayIndex]}
                  </span>

                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      isRest ? "bg-slate-300" : "bg-emerald-500"
                    }`}
                  />
                </div>

                <div className="mt-4 flex-1">
                  <p
                    className={`text-sm font-semibold ${
                      isRest ? "text-slate-500" : "text-emerald-800"
                    }`}
                  >
                    {typeNames[day.type] || day.type}
                  </p>
                </div>

                <p className="mt-3 flex items-center gap-1 text-xs text-slate-500">
                  <Clock3 size={13} />
                  {day.minutes ? `${day.minutes} menit` : "—"}
                </p>
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Hari latihan
          </div>

          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
            Hari istirahat
          </div>
        </div>
      </section>

      {/* Actions */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={onTracking}
          className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
        >
          Lihat Tracking
          <ArrowRight size={17} />
        </button>

        <button
          type="button"
          onClick={onReset}
          className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          <RotateCcw size={16} />
          Buat Rekomendasi Lagi
        </button>
      </div>
    </div>
  );
}

// =====================================================
// MAIN PAGE
// =====================================================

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

  // ===================================================
  // FORM HANDLERS
  // ===================================================

  const setField = (id: string, key: keyof FormRow, value: string) => {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, [key]: value } : row)),
    );
  };

  const setRpe = (id: string, value: number) => {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, rpe: value } : row)),
    );
  };

  const toggleDay = (day: number) => {
    setAvailable((current) =>
      current.includes(day)
        ? current.filter((item) => item !== day)
        : [...current, day].sort((a, b) => a - b),
    );
  };

  // ===================================================
  // VALIDATION AND PREPARATION
  // ===================================================

  function prepareWithBirthDate(profileBirthDate: string): ActivityRow[] {
    const parsed = rows
      .map((row, index) => {
        if (!row.startTime) {
          throw new Error(`Tanggal aktivitas ${index + 1} wajib diisi.`);
        }

        const start = new Date(row.startTime);
        const distance = Number(row.distance);
        const duration = Number(row.duration);

        if (Number.isNaN(start.getTime()) || start.getTime() > Date.now()) {
          throw new Error(
            `Tanggal aktivitas ${index + 1} tidak valid atau berada di masa depan.`,
          );
        }

        if (
          !row.distance ||
          !Number.isFinite(distance) ||
          distance <= 0 ||
          !row.duration ||
          !Number.isFinite(duration) ||
          duration <= 0
        ) {
          throw new Error(
            `Jarak dan durasi aktivitas ${index + 1} harus positif.`,
          );
        }

        const age = ageOnDate(profileBirthDate, row.startTime);

        if (!Number.isInteger(age) || age < 18 || age > 90) {
          throw new Error(
            "Versi prototipe ini ditujukan untuk pengguna usia 18–90 tahun.",
          );
        }

        const average = Number(row.averageHr);
        const peak = Number(row.peakHr);

        if (
          !row.averageHr ||
          !row.peakHr ||
          !Number.isFinite(average) ||
          !Number.isFinite(peak) ||
          average < 35 ||
          average > 240 ||
          peak < 35 ||
          peak > 240 ||
          peak < average
        ) {
          throw new Error(
            `Average HR / Maximum HR sesi ${index + 1} tidak valid.`,
          );
        }

        if (!Number.isInteger(row.rpe) || row.rpe < 1 || row.rpe > 10) {
          throw new Error(`RPE sesi ${index + 1} harus antara 1–10.`);
        }

        return {
          start_time: start.toISOString(),
          distance_km: distance,
          duration_min: duration,
          pace_min_per_km: duration / distance,
          average_hr: average,
          peak_hr: peak,
          rpe: row.rpe,
          age_years: age,
        };
      })
      .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));

    if (new Set(parsed.map((row) => row.start_time)).size !== parsed.length) {
      throw new Error("Ada dua sesi input dengan waktu identik.");
    }

    return parsed;
  }

  // ===================================================
  // SUBMIT - EXISTING CLUSTERING LOGIC
  // ===================================================

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (loading) return;

    setLoading(true);
    setError("");
    setResult(null);

    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();

      if (authError || !auth.user) {
        throw new Error("Silakan login kembali.");
      }

      const userId = auth.user.id;

      const { data: profile, error: profileError } = await supabase
        .from("users")
        .select("birth_date")
        .eq("user_id", userId)
        .single();

      if (profileError || !profile?.birth_date) {
        throw new Error("Tanggal lahir tidak ditemukan di profil.");
      }

      const prepared = prepareWithBirthDate(profile.birth_date);

      const last = prepared[prepared.length - 1];

      const cutoff = new Date(
        Date.parse(last.start_time) - 7 * 86400000,
      ).toISOString();

      // Duplicate guard against existing records.
      const { data: duplicate, error: duplicateError } = await supabase
        .from("running_activity")
        .select("activity_id,start_time")
        .eq("user_id", userId)
        .in(
          "start_time",
          prepared.map((row) => row.start_time),
        );

      if (duplicateError) {
        throw duplicateError;
      }

      if (duplicate?.length) {
        throw new Error(
          "Sesi dengan waktu yang sama sudah tersimpan. Jangan input ulang.",
        );
      }

      // Read persisted history before insertion.
      const { data: historyRaw, error: histError } = await supabase
        .from("running_activity")
        .select(
          "activity_id,start_time,duration_min,distance_km,pace_min_per_km,average_hr,peak_hr,rpe,age_years",
        )
        .eq("user_id", userId)
        .gte("start_time", cutoff)
        .lt("start_time", last.start_time)
        .order("start_time", {
          ascending: true,
        })
        .limit(1000);

      if (histError) {
        throw histError;
      }

      const { data: older, error: olderError } = await supabase
        .from("running_activity")
        .select(
          "activity_id,start_time,duration_min,distance_km,pace_min_per_km,average_hr,peak_hr,rpe,age_years",
        )
        .eq("user_id", userId)
        .lt("start_time", last.start_time)
        .order("start_time", {
          ascending: false,
        })
        .limit(1)
        .maybeSingle();

      if (olderError) {
        throw olderError;
      }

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
          (row) => Date.parse(row.start_time) < Date.parse(last.start_time),
        ),
      ].sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));

      const previous =
        beforeLast[beforeLast.length - 1] || (older ? asActivity(older) : null);

      // Feature extraction and prediction.
      const features = buildFeatures(beforeLast, last, previous);

      const prediction = predictCluster(features);

      const plan = makePlan({
        cluster: prediction.clusterLabel,
        goal,
        recentWeeklyFrequency: features.runs_last_7d + 1,
        recoveryReady,
        hasWarningSymptoms: warning,
        availableDays: available,
        referencePaceMinPerKm: features.pace_min_per_km,
      });

      if (plan.requiresReview || plan.frequency < 1) {
        throw new Error(plan.reason);
      }

      // Persist activities only after validation.
      const { data: inserted, error: activityError } = await supabase
        .from("running_activity")
        .insert(
          prepared.map((row) => ({
            user_id: userId,
            start_time: row.start_time,
            duration_min: row.duration_min,
            distance_km: row.distance_km,
            pace_min_per_km: Number(row.pace_min_per_km.toFixed(4)),
            average_hr: row.average_hr,
            peak_hr: row.peak_hr,
            rpe: row.rpe,
            age_years: row.age_years,
          })),
        )
        .select("activity_id,start_time");

      if (activityError) {
        throw activityError;
      }

      const { data: recommendation, error: recError } = await supabase
        .from("recommendation")
        .insert({
          user_id: userId,
          cluster_label: prediction.clusterLabel,

          // Keep legacy field for existing screens.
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

      if (recError) {
        throw recError;
      }

      const linked = [
        ...fromDb.map((row) => row.activity_id),
        ...(inserted || []).map((row) => row.activity_id),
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

        if (linkError) {
          console.warn(
            "Recommendation saved, but linking activities failed:",
            linkError,
          );
        }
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

  // ===================================================
  // RENDER
  // ===================================================

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <PageHeader
        title="Rekomendasi Latihan"
        description="Analisis aktivitas lari dan dapatkan rekomendasi frekuensi serta jadwal latihan mingguan."
      />
      

      {/* Intro */}
      <section className="relative overflow-hidden rounded-2xl bg-slate-900 p-6 text-white sm:p-8">
        <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-emerald-500/10" />

        <div className="relative flex items-start justify-between gap-4">
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-300">
              <Activity size={13} />
              RUNWISE TRAINING
            </span>

            <h1 className="mt-4 text-2xl font-bold leading-tight sm:text-3xl">
              Rencanakan Latihanmu
            </h1>

            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Catat aktivitas lari, tentukan fokus latihan, dan dapatkan
              rekomendasi frekuensi serta jadwal mingguan.
            </p>
          </div>

          <div className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/10 text-emerald-300 sm:flex">
            <Footprints size={28} />
          </div>
        </div>

        {/* Progress steps */}
        <div className="relative mt-7 grid grid-cols-3 gap-2">
          {[
            {
              number: "01",
              label: "Aktivitas",
            },
            {
              number: "02",
              label: "Tujuan",
            },
            {
              number: "03",
              label: "Jadwal",
            },
          ].map((step) => (
            <div
              key={step.number}
              className="flex min-w-0 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-3"
            >
              <span className="text-xs font-bold text-emerald-300">
                {step.number}
              </span>

              <span className="truncate text-xs font-medium text-slate-200">
                {step.label}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Error */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <AlertCircle size={19} className="mt-0.5 shrink-0" />

          <div className="min-w-0">
            <p className="font-semibold">Tidak dapat membuat rekomendasi</p>

            <p className="mt-1 leading-relaxed">{error}</p>
          </div>
        </div>
      )}

      {result ? (
        <RecommendationResult
          result={result}
          onReset={() => {
            setResult(null);
            setRows([newRow()]);
            setError("");
          }}
          onTracking={() => router.push("/tracking")}
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* =======================================
              STEP 01 - RUNNING ACTIVITY
          ======================================= */}
          <SectionCard
            number="01"
            title="Riwayat Sesi Lari"
            description="Masukkan data aktivitas yang akan digunakan untuk analisis latihan."
            icon={Footprints}
          >
            <div className="space-y-4">
              {rows.map((row, index) => (
                <ActivityFormCard
                  key={row.id}
                  row={row}
                  index={index}
                  canRemove={rows.length > 1}
                  onRemove={() =>
                    setRows((current) =>
                      current.filter((item) => item.id !== row.id),
                    )
                  }
                  onFieldChange={(key, value) => setField(row.id, key, value)}
                  onRpeChange={(value) => setRpe(row.id, value)}
                />
              ))}

              <button
                type="button"
                onClick={() => setRows((current) => [...current, newRow()])}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 px-4 py-3.5 text-sm font-semibold text-emerald-700 transition hover:border-emerald-500 hover:bg-emerald-50"
              >
                <Plus size={17} />
                Tambah Sesi Lari
              </button>
            </div>
          </SectionCard>

          {/* =======================================
              STEP 02 - TRAINING GOAL
          ======================================= */}
          <SectionCard
            number="02"
            title="Fokus Latihan"
            description="Pilih satu fokus yang ingin diprioritaskan dalam rekomendasi."
            icon={Target}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {goals.map((option) => {
                const Icon = option.icon;
                const selected = goal === option.value;

                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setGoal(option.value)}
                    className={`group relative flex min-h-32 flex-col rounded-2xl border p-4 text-left transition-all ${
                      selected
                        ? "border-emerald-500 bg-emerald-50 shadow-sm"
                        : "border-slate-200 bg-white hover:border-emerald-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="mb-4 flex w-full items-center justify-between">
                      <div
                        className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                          selected
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        <Icon size={20} />
                      </div>

                      <div
                        className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                          selected
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {selected && <Check size={12} />}
                      </div>
                    </div>

                    <p
                      className={`text-sm font-bold ${
                        selected ? "text-emerald-900" : "text-slate-800"
                      }`}
                    >
                      {option.label}
                    </p>

                    <p className="mt-1 text-xs leading-relaxed text-slate-500">
                      {option.detail}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3.5">
              <Info size={16} className="mt-0.5 shrink-0 text-slate-400" />

              <p className="text-xs leading-relaxed text-slate-500">
                Fokus latihan membantu menentukan jenis sesi. Frekuensi tetap
                disesuaikan dengan hasil analisis dan kondisi pemulihan.
              </p>
            </div>
          </SectionCard>

          {/* =======================================
              STEP 03 - SCHEDULE ADJUSTMENT
          ======================================= */}
          <SectionCard
            number="03"
            title="Penyesuaian Jadwal"
            description="Sesuaikan kondisi tubuh dan hari yang tersedia untuk latihan."
            icon={CalendarDays}
          >
            <div className="space-y-5">
              {/* Recovery status */}
              <div className="grid gap-3 md:grid-cols-2">
                <StatusToggle
                  checked={recoveryReady}
                  onChange={setRecoveryReady}
                  title="Pemulihan Memadai"
                  description="Tubuh terasa cukup pulih untuk berlatih."
                  icon={HeartPulse}
                />

                <StatusToggle
                  checked={warning}
                  onChange={setWarning}
                  title="Ada Keluhan Fisik"
                  description="Nyeri, cedera, atau gejala yang mengkhawatirkan."
                  icon={AlertCircle}
                  danger
                />
              </div>

              {/* Available days */}
              <div className="border-t border-slate-100 pt-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-800">
                      Hari yang Tersedia
                    </h3>

                    <p className="mt-1 text-xs text-slate-500">
                      Pilih hari ketika kamu bisa berlari.
                    </p>
                  </div>

                  <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                    {available.length} hari dipilih
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                  {dayNames.map((day, index) => {
                    const selected = available.includes(index);

                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleDay(index)}
                        className={`flex min-h-20 flex-col items-center justify-center gap-2 rounded-xl border px-2 py-3 transition ${
                          selected
                            ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-slate-50 text-slate-400 hover:border-slate-300"
                        }`}
                      >
                        <span className="text-xs font-semibold">
                          {shortDayNames[index]}
                        </span>

                        <span
                          className={`flex h-6 w-6 items-center justify-center rounded-full ${
                            selected
                              ? "bg-emerald-600 text-white"
                              : "border border-slate-200 bg-white"
                          }`}
                        >
                          {selected && <Check size={14} />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <p className="mt-3 text-xs text-slate-400">
                  Hari tersedia tidak selalu menjadi hari latihan. Sistem tetap
                  mempertimbangkan waktu istirahat.
                </p>
              </div>
            </div>
          </SectionCard>

          {/* =======================================
              SUBMIT
          ======================================= */}
          <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-5 sm:p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900">
                  Siap Membuat Rekomendasi?
                </h3>

                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {rows.length} sesi aktivitas • {available.length} hari
                  tersedia • {goals.find((item) => item.value === goal)?.label}
                </p>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    Memproses...
                  </>
                ) : (
                  <>
                    Buat Rekomendasi
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
