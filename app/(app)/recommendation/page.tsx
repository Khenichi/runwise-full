"use client";
import { useEffect, useRef, useState } from "react";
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
//* =====================================================*
//* TYPES*
//* =====================================================*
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
  frequency: number;
  reason: string;
  days: PlanDay[];
  isInitial: boolean;
  effectiveStart: string;
};
type GoalOption = {
  value: Goal;
  label: string;
  detail: string;
  icon: LucideIcon;
};
type StoredActivity = ActivityRow & {
  activity_id?: string;
};
type PlanResult = {
  frequency: number;
  reason: string;
  days: PlanDay[];
};
const DAY_MS = 86400000;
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
    detail:
      "Membangun daya tahan aerobik melalui latihan lari dengan intensitas ringan hingga sedang.",
    icon: HeartPulse,
  },
  {
    value: "TEMPO",
    label: "Tempo / Threshold",
    detail:
      "Melatih kemampuan mempertahankan kecepatan lari pada intensitas yang lebih menantang.",
    icon: TrendingUp,
  },
  {
    value: "INTERVAL",
    label: "Interval / Speed",
    detail:
      "Mengembangkan kecepatan melalui pengulangan sesi lari cepat yang diselingi pemulihan.",
    icon: Zap,
  },
  {
    value: "RECOVERY",
    label: "Recovery / Easy",
    detail:
      "Mendukung pemulihan melalui aktivitas lari ringan dengan beban latihan yang lebih rendah.",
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
//* =====================================================*
//* HELPERS*
//* =====================================================*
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
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(
    2,
    "0",
  )} /km`;
}
function isRowEmpty(row: FormRow): boolean {
  return (
    !row.startTime &&
    !row.distance &&
    !row.duration &&
    !row.averageHr &&
    !row.peakHr
  );
}
function isValidActivity(row: ActivityRow): boolean {
  return (
    Number.isFinite(Date.parse(row.start_time)) &&
    Number.isFinite(row.distance_km) &&
    row.distance_km > 0 &&
    Number.isFinite(row.duration_min) &&
    row.duration_min > 0 &&
    Number.isFinite(row.average_hr) &&
    row.average_hr >= 35 &&
    row.average_hr <= 240 &&
    Number.isFinite(row.peak_hr) &&
    row.peak_hr >= row.average_hr &&
    row.peak_hr <= 240 &&
    Number.isFinite(row.rpe) &&
    row.rpe >= 1 &&
    row.rpe <= 10 &&
    Number.isFinite(row.age_years) &&
    row.age_years >= 18 &&
    row.age_years <= 90
  );
}
function convertStoredActivity(
  row: Record<string, unknown>,
  birthDate: string,
): StoredActivity {
  const startTime = String(row.start_time);
  const distance = Number(row.distance_km);
  const duration = Number(row.duration_min);
  return {
    activity_id: String(row.activity_id),
    start_time: startTime,
    distance_km: distance,
    duration_min: duration,
    pace_min_per_km: distance > 0 ? duration / distance : NaN,
    average_hr: row.average_hr == null ? NaN : Number(row.average_hr),
    peak_hr: row.peak_hr == null ? NaN : Number(row.peak_hr),
    rpe: row.rpe == null ? NaN : Number(row.rpe),
    age_years: ageOnDate(birthDate, startTime),
  };
}
//* =====================================================*
//* INITIAL RECOMMENDATION*
//* =====================================================*
//* Dipakai jika data aktivitas terbaru belum mencukupi.*
//* Tidak menggunakan prediksi K-Means.*
//* Tujuan TEMPO/INTERVAL tetap diperhatikan, tetapi*
//* latihan intensif belum langsung diberikan.*
function makeInitialPlan(
  goal: Goal,
  availableDays: number[],
  isReturning: boolean,
): PlanResult {
  const sortedDays = [...new Set(availableDays)]
    .filter((day) => day >= 0 && day <= 6)
    .sort((a, b) => a - b);
  if (sortedDays.length === 0) {
    throw new Error("Pilih minimal satu hari latihan.");
  }
  const targetFrequency = Math.min(
    sortedDays.length,
    goal === "RECOVERY" ? 2 : 3,
  );
  //* Sebarkan sesi agar tidak terlalu berdekatan.*
  const combinations = (items: number[], count: number): number[][] => {
    if (count === 0) return [[]];
    if (items.length < count) return [];
    const result: number[][] = [];
    for (let i = 0; i <= items.length - count; i++) {
      for (const rest of combinations(items.slice(i + 1), count - 1)) {
        result.push([items[i], ...rest]);
      }
    }
    return result;
  };
  const options = combinations(sortedDays, targetFrequency);
  const score = (days: number[]) => {
    if (days.length <= 1) return 0;
    let total = 0;
    for (let i = 0; i < days.length; i++) {
      const current = days[i];
      const next =
        days[(i + 1) % days.length] + (i === days.length - 1 ? 7 : 0);
      const gap = next - current;
      //* Penalti sesi berurutan.*
      if (gap === 1) total += 10;
      //* Usahakan jarak antarsesi merata.*
      total += Math.pow(gap - 7 / days.length, 2);
    }
    return total;
  };
  const selectedDays =
    options.sort((a, b) => score(a) - score(b))[0] ||
    sortedDays.slice(0, targetFrequency);
  const plan: PlanDay[] = dayNames.map((_, dayIndex) => {
    const trainingIndex = selectedDays.indexOf(dayIndex);
    if (trainingIndex === -1) {
      return {
        dayIndex,
        type: "REST",
        minutes: 0,
      };
    }
    if (goal === "RECOVERY") {
      return {
        dayIndex,
        type: "RECOVERY",
        minutes: 15 + trainingIndex * 5,
      };
    }
    if (goal === "AEROBIC") {
      return {
        dayIndex,
        type:
          trainingIndex === targetFrequency - 1 && targetFrequency >= 3
            ? "LONG_EASY"
            : "EASY",
        minutes:
          trainingIndex === targetFrequency - 1 && targetFrequency >= 3
            ? 30
            : 20,
      };
    }
    //* Untuk pemula, tujuan tempo/interval*
    //* diawali dengan fondasi lari ringan.*
    return {
      dayIndex,
      type: "EASY",
      minutes: trainingIndex === targetFrequency - 1 ? 25 : 20,
    };
  });
  const introduction = isReturning
    ? "Karena aktivitas lari terbaru belum mencukupi, latihan dimulai kembali secara bertahap."
    : "Karena data aktivitas lari belum mencukupi, rekomendasi awal dibuat dengan intensitas ringan.";
  const goalExplanation: Record<Goal, string> = {
    AEROBIC:
      "Fokus latihan diarahkan untuk membangun daya tahan melalui easy run.",
    TEMPO:
      "Untuk mencapai tujuan tempo, latihan diawali dengan membangun dasar kebugaran sebelum menambahkan sesi tempo.",
    INTERVAL:
      "Untuk mencapai tujuan kecepatan, latihan diawali dengan easy run sebelum menambahkan sesi interval.",
    RECOVERY: "Fokus latihan diarahkan pada aktivitas ringan dan pemulihan.",
  };
  return {
    frequency: targetFrequency,
    days: plan,
    reason:
      `${introduction} ` +
      `${goalExplanation[goal]} ` +
      `Jadwal disesuaikan dengan ${sortedDays.length} hari yang tersedia. ` +
      "Durasi dapat disesuaikan dengan kemampuan dan kondisi tubuh.",
  };
}
//* =====================================================*
//* REUSABLE COMPONENTS*
//* =====================================================*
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
          <span className="text-[11px] font-semibold tracking-wide text-emerald-600">
            LANGKAH {number}
          </span>
          <h2 className="mt-1 text-base font-bold text-slate-900 sm:text-lg">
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
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        className="h-11 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/10"
      />
    </label>
  );
}
//* =====================================================*
//* ACTIVITY FORM*
//* =====================================================*
function ActivityFormCard({
  row,
  index,
  onRemove,
  onFieldChange,
  onRpeChange,
}: {
  row: FormRow;
  index: number;
  onRemove: () => void;
  onFieldChange: (key: keyof FormRow, value: string) => void;
  onRpeChange: (value: number) => void;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-3">
        <div className="flex items-center gap-3">
          <Footprints size={19} className="text-emerald-600" />
          <p className="text-sm font-bold text-slate-900">
            Sesi Lari {index + 1}
          </p>
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700"
        >
          <Trash2 size={15} />
          Hapus
        </button>
      </div>
      <div className="space-y-5 p-4 sm:p-5">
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
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-slate-800">
                Tingkat Usaha (RPE)
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Seberapa berat latihan ini terasa?
              </p>
            </div>
            <span className="text-sm font-bold text-emerald-700">
              {row.rpe}/10
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={10}
            value={row.rpe}
            onChange={(event) => onRpeChange(Number(event.target.value))}
            className="w-full accent-emerald-600"
          />
          <div className="mt-2 flex justify-between text-xs text-slate-500">
            <span>Sangat ringan</span>
            <span>{getRpeLabel(row.rpe)}</span>
            <span>Sangat berat</span>
          </div>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-medium text-emerald-800">
            <Gauge size={17} />
            Pace Otomatis
          </div>
          <span className="font-bold text-emerald-800">
            {formatPace(row.distance, row.duration)}
          </span>
        </div>
      </div>
    </div>
  );
}
//* =====================================================*
//* RECOMMENDATION RESULT*
//* =====================================================*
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
  const totalMinutes = result.days.reduce(
    (sum, day) => sum + (day.minutes || 0),
    0,
  );
  const effectiveStart = new Date(result.effectiveStart);
  const weekStart = new Date(effectiveStart);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  return (
    <div className="space-y-5">
      <section className="rounded-2xl bg-slate-900 p-6 text-white sm:p-8">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500">
          <CheckCircle2 size={25} />
        </div>
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
          {result.isInitial
            ? "Rekomendasi Awal"
            : "Rekomendasi Berhasil Dibuat"}
        </p>
        <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
          Jadwal Latihanmu Siap!
        </h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-300">
          {result.isInitial
            ? "Rencana latihan disusun secara bertahap berdasarkan tujuan dan hari yang tersedia."
            : "Rencana latihan disusun berdasarkan riwayat aktivitas, tujuan latihan, dan ketersediaan waktumu."}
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
            <p className="text-xs text-slate-300">Total Durasi</p>
            <p className="mt-2 text-3xl font-bold">
              {totalMinutes}
              <span className="ml-1 text-sm font-normal text-slate-300">
                menit/minggu
              </span>
            </p>
          </div>
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-3 flex items-center gap-2">
          <Info size={19} className="text-emerald-600" />
          <h3 className="font-bold text-slate-900">Dasar Rekomendasi</h3>
        </div>
        <p className="text-sm leading-7 text-slate-600">{result.reason}</p>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <CalendarDays size={20} />
          </div>
          <div>
            <h3 className="font-bold text-slate-900">
              Rencana Latihan Mingguan
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Berlaku mulai{" "}
              {effectiveStart.toLocaleDateString("id-ID", {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
              . Jadwal mingguan lengkap berlaku pada minggu berikutnya.
            </p>
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
          {result.days.map((day) => {
            const scheduleDate = new Date(weekStart);
            scheduleDate.setDate(weekStart.getDate() + day.dayIndex);
            const notStarted = scheduleDate < effectiveStart;
            const isRest = day.type === "REST";
            const muted = isRest || notStarted;
            return (
              <div
                key={day.dayIndex}
                className={`flex min-h-32 flex-col rounded-xl border p-3.5 ${
                  muted
                    ? "border-slate-200 bg-slate-50"
                    : "border-emerald-200 bg-emerald-50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">
                    {dayNames[day.dayIndex]}
                  </span>
                  <span
                    className={`h-2 w-2 rounded-full ${
                      muted ? "bg-slate-300" : "bg-emerald-500"
                    }`}
                  />
                </div>
                <div className="mt-4 flex-1">
                  <p
                    className={`text-sm font-semibold ${
                      muted ? "text-slate-500" : "text-emerald-800"
                    }`}
                  >
                    {notStarted
                      ? "Belum berlaku"
                      : typeNames[day.type] || day.type}
                  </p>
                </div>
                <p className="mt-3 flex items-center gap-1 text-xs text-slate-500">
                  <Clock3 size={13} />
                  {!notStarted && day.minutes ? `${day.minutes} menit` : "—"}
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
            Hari istirahat / belum berlaku
          </div>
        </div>
      </section>
      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={onTracking}
          className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Lihat Tracking
          <ArrowRight size={17} />
        </button>
        <button
          type="button"
          onClick={onReset}
          className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-3.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RotateCcw size={16} />
          Buat Rekomendasi Lagi
        </button>
      </div>
    </div>
  );
}
//* =====================================================*
//* MAIN PAGE*
//* =====================================================*
export default function RecommendationPage() {
  const router = useRouter();
  //* Tidak wajib mengisi sesi lari.*
  const [rows, setRows] = useState<FormRow[]>([]);
  const [goal, setGoal] = useState<Goal>("AEROBIC");
  const [available, setAvailable] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!error) return;
    const frame = requestAnimationFrame(() => {
      errorRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [error]);
  //* ===================================================*
  //* FORM HANDLERS*
  //* ===================================================*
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
  //* ===================================================*
  //* PREPARE OPTIONAL ACTIVITIES*
  //* ===================================================*
  function prepareWithBirthDate(birthDate: string): ActivityRow[] {
    const parsed = rows
      .filter((row) => !isRowEmpty(row))
      .map((row, index) => {
        if (
          !row.startTime ||
          !row.distance ||
          !row.duration ||
          !row.averageHr ||
          !row.peakHr
        ) {
          throw new Error(
            `Lengkapi seluruh data sesi lari ${index + 1}, atau hapus sesi tersebut.`,
          );
        }
        const start = new Date(row.startTime);
        const distance = Number(row.distance);
        const duration = Number(row.duration);
        const average = Number(row.averageHr);
        const peak = Number(row.peakHr);
        if (Number.isNaN(start.getTime()) || start.getTime() > Date.now()) {
          throw new Error(`Tanggal sesi ${index + 1} tidak valid.`);
        }
        if (
          !Number.isFinite(distance) ||
          distance <= 0 ||
          !Number.isFinite(duration) ||
          duration <= 0
        ) {
          throw new Error(`Jarak dan durasi sesi ${index + 1} harus positif.`);
        }
        if (
          !Number.isFinite(average) ||
          !Number.isFinite(peak) ||
          average < 35 ||
          average > 240 ||
          peak < average ||
          peak > 240
        ) {
          throw new Error(`Data detak jantung sesi ${index + 1} tidak valid.`);
        }
        if (!Number.isInteger(row.rpe) || row.rpe < 1 || row.rpe > 10) {
          throw new Error(`RPE sesi ${index + 1} harus 1–10.`);
        }
        const age = ageOnDate(birthDate, row.startTime);
        if (!Number.isInteger(age) || age < 18 || age > 90) {
          throw new Error(
            "Versi prototipe ditujukan untuk pengguna usia 18–90 tahun.",
          );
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
      throw new Error("Ada dua sesi dengan waktu identik.");
    }
    return parsed;
  }
  //* ===================================================*
  //* GENERATE RECOMMENDATION*
  //* ===================================================*
  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      if (available.length === 0) {
        throw new Error("Pilih minimal satu hari latihan.");
      }
      //* -----------------------------------------------*
      //* AUTH*
      //* -----------------------------------------------*
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) {
        throw new Error("Silakan login kembali.");
      }
      const userId = auth.user.id;
      //* -----------------------------------------------*
      //* PROFILE*
      //* -----------------------------------------------*
      const { data: profile, error: profileError } = await supabase
        .from("users")
        .select("birth_date")
        .eq("user_id", userId)
        .single();
      if (profileError || !profile?.birth_date) {
        throw new Error("Tanggal lahir tidak ditemukan di profil.");
      }
      const birthDate = profile.birth_date;
      const currentAge = ageOnDate(birthDate, new Date().toISOString());
      if (!Number.isInteger(currentAge) || currentAge < 18 || currentAge > 90) {
        throw new Error(
          "Versi prototipe ditujukan untuk pengguna usia 18–90 tahun.",
        );
      }
      //* -----------------------------------------------*
      //* OPTIONAL MANUAL ACTIVITIES*
      //* -----------------------------------------------*
      const prepared = prepareWithBirthDate(birthDate);
      //* -----------------------------------------------*
      //* FETCH SAVED HISTORY*
      //* -----------------------------------------------*
      const { data: historyRaw, error: historyError } = await supabase
        .from("running_activity")
        .select(
          "activity_id,start_time,duration_min,distance_km,pace_min_per_km,average_hr,peak_hr,rpe,age_years",
        )
        .eq("user_id", userId)
        .lte("start_time", new Date().toISOString())
        .order("start_time", {
          ascending: false,
        })
        .limit(1000);
      if (historyError) {
        throw historyError;
      }
      const history: StoredActivity[] = (historyRaw || []).map((row) =>
        convertStoredActivity(row as Record<string, unknown>, birthDate),
      );
      //* -----------------------------------------------*
      //* DUPLICATE VALIDATION*
      //* -----------------------------------------------*
      const existingTimes = new Set(
        history.map((row) => Date.parse(row.start_time)),
      );
      for (const activity of prepared) {
        if (existingTimes.has(Date.parse(activity.start_time))) {
          throw new Error(
            "Sesi dengan waktu yang sama sudah tersimpan. Jangan input ulang.",
          );
        }
      }
      //* -----------------------------------------------*
      //* MERGE HISTORY*
      //* -----------------------------------------------*
      const allActivities: StoredActivity[] = [...history, ...prepared].sort(
        (a, b) => Date.parse(a.start_time) - Date.parse(b.start_time),
      );
      const now = Date.now();
      const cutoff = now - 7 * DAY_MS;
      const recentActivities = allActivities.filter((row) => {
        const time = Date.parse(row.start_time);
        return time >= cutoff && time <= now && isValidActivity(row);
      });
      //* -----------------------------------------------*
      //* SELECT RECOMMENDATION METHOD*
      //* -----------------------------------------------*
      let plan: PlanResult;
      let isInitial = true;
      let clusterLabel: number | null = null;
      let modelVersion = "rule-based-initial";
      let modelFeatures: Record<string, number> | null = null;
      //* Minimal dua aktivitas valid pada tujuh hari*
      //* terakhir. Jika tidak cukup, gunakan aturan*
      //* rekomendasi awal.*
      if (recentActivities.length >= 2) {
        const last = recentActivities[recentActivities.length - 1];
        const lastTime = Date.parse(last.start_time);
        const historicalCutoff = lastTime - 7 * DAY_MS;
        const beforeLast = allActivities
          .filter((row) => {
            const time = Date.parse(row.start_time);
            return (
              time >= historicalCutoff &&
              time < lastTime &&
              isValidActivity(row)
            );
          })
          .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
        const previous = beforeLast[beforeLast.length - 1] || null;
        try {
          const features = buildFeatures(beforeLast, last, previous);
          const validFeatures = Object.values(features).every(
            (value) => typeof value === "number" && Number.isFinite(value),
          );
          if (validFeatures) {
            const prediction = predictCluster(features);
            const generatedPlan = makePlan({
              cluster: prediction.clusterLabel,
              goal,
              recentWeeklyFrequency: recentActivities.length,
              recoveryReady: true,
              hasWarningSymptoms: false,
              availableDays: available,
              referencePaceMinPerKm: features.pace_min_per_km,
            });
            if (!generatedPlan.requiresReview && generatedPlan.frequency >= 1) {
              plan = {
                frequency: generatedPlan.frequency,
                days: generatedPlan.days,
                reason: generatedPlan.reason,
              };
              isInitial = false;
              clusterLabel = prediction.clusterLabel;
              modelVersion = prediction.modelVersion;
              modelFeatures = features;
            } else {
              throw new Error(generatedPlan.reason);
            }
          } else {
            throw new Error("Fitur aktivitas belum lengkap.");
          }
        } catch (modelError) {
          console.warn("Model prediction unavailable:", modelError);
          plan = makeInitialPlan(goal, available, history.length > 0);
        }
      } else {
        plan = makeInitialPlan(goal, available, history.length > 0);
      }
      //* -----------------------------------------------*
      //* USER-FACING REASON*
      //* -----------------------------------------------*
      //* Alasan dari engine dapat memuat informasi*
      //* teknis. Tampilkan alasan yang lebih mudah*
      //* dipahami tanpa nomor cluster.*
      const publicReason = isInitial
        ? plan.reason
        : `Rekomendasi disusun berdasarkan ${
            recentActivities.length
          } aktivitas lari terbaru, fokus ${
            goals.find((item) => item.value === goal)?.label || "latihan"
          }, serta ${available.length} hari yang tersedia. ` +
          `Frekuensi yang disarankan adalah ${plan.frequency} sesi per minggu. ` +
          "Jadwal juga mempertimbangkan waktu istirahat agar latihan dapat dilakukan secara bertahap.";
      //* -----------------------------------------------*
      //* SAVE NEW ACTIVITIES*
      //* -----------------------------------------------*
      let insertedActivities: {
        activity_id: string;
      }[] = [];
      if (prepared.length > 0) {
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
          .select("activity_id");
        if (activityError) {
          throw activityError;
        }
        insertedActivities = inserted || [];
      }
      //* -----------------------------------------------*
      //* SAVE RECOMMENDATION*
      //* -----------------------------------------------*
      const selectedIntensity =
        goal === "RECOVERY"
          ? "rendah"
          : goal === "AEROBIC"
            ? "sedang"
            : "tinggi";
      const { data: recommendation, error: recError } = await supabase
        .from("recommendation")
        .insert({
          user_id: userId,
          //* NULL untuk rekomendasi awal.*
          //* Tidak memalsukan hasil K-Means.*
          cluster_label: clusterLabel,
          selected_intensity: selectedIntensity,
          recommended_frequency_per_week: plan.frequency,
          training_goal: goal,
          model_version: modelVersion,
          model_features: modelFeatures,
          training_plan: plan.days,
          recommendation_reason: publicReason,
        })
        .select("recommendation_id,created_at")
        .single();
      if (recError) {
        throw recError;
      }
      //* -----------------------------------------------*
      //* LINK ACTIVITIES*
      //* -----------------------------------------------*
      const linkedIds = [
        ...recentActivities
          .map((row) => row.activity_id)
          .filter((id): id is string => Boolean(id)),
        ...insertedActivities.map((row) => row.activity_id),
      ];
      const uniqueIds = [...new Set(linkedIds)];
      if (uniqueIds.length > 0) {
        const { error: linkError } = await supabase
          .from("recommendation_activity")
          .insert(
            uniqueIds.map((activity_id) => ({
              recommendation_id: recommendation.recommendation_id,
              activity_id,
            })),
          );
        if (linkError) {
          console.warn(
            "Recommendation saved, but activity linking failed:",
            linkError,
          );
        }
      }
      //* -----------------------------------------------*
      //* DISPLAY RESULT*
      //* -----------------------------------------------*
      // Tracking menggunakan tanggal lokal besok sebagai awal berlaku.
      const effectiveDate = new Date(recommendation.created_at);
      effectiveDate.setHours(0, 0, 0, 0);
      effectiveDate.setDate(effectiveDate.getDate() + 1);

      setResult({
        id: recommendation.recommendation_id,
        frequency: plan.frequency,
        reason: publicReason,
        days: plan.days,
        isInitial,
        effectiveStart: effectiveDate.toISOString(),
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
  //* ===================================================*
  //* RENDER*
  //* ===================================================*
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <PageHeader
        title="Rekomendasi Latihan"
        description="Dapatkan rekomendasi frekuensi dan jadwal latihan mingguan sesuai kebutuhanmu."
      />
      {/** INTRO **/}
      <section className="rounded-2xl bg-slate-900 p-6 text-white sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-300">
              <Activity size={13} />
              RUNWISE TRAINING
            </span>
            <h1 className="mt-4 text-2xl font-bold sm:text-3xl">
              Rencanakan Latihanmu
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Baik baru mulai berlari maupun sudah rutin latihan, RunWise
              membantu menyusun jadwal yang sesuai dengan tujuan dan
              ketersediaan waktumu.
            </p>
          </div>
          <Footprints size={30} className="hidden text-emerald-300 sm:block" />
        </div>
        <div className="mt-7 grid grid-cols-3 gap-2">
          {[
            ["01", "Aktivitas"],
            ["02", "Tujuan"],
            ["03", "Jadwal"],
          ].map(([number, label]) => (
            <div
              key={number}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-3"
            >
              <span className="text-xs font-bold text-emerald-300">
                {number}
              </span>
              <span className="truncate text-xs text-slate-200">{label}</span>
            </div>
          ))}
        </div>
      </section>
      {/** ERROR **/}
      {error && (
        <div
          ref={errorRef}
          role="alert"
          tabIndex={-1}
          className="scroll-mt-24 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <AlertCircle size={19} className="shrink-0" />
          <div>
            <p className="font-semibold">Tidak dapat membuat rekomendasi</p>
            <p className="mt-1">{error}</p>
          </div>
        </div>
      )}
      {result ? (
        <RecommendationResult
          result={result}
          onReset={() => {
            setResult(null);
            setRows([]);
            setError("");
          }}
          onTracking={() => router.push("/tracking")}
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {/** STEP 01 **/}
          <SectionCard
            number="01"
            title="Riwayat Sesi Lari"
            description="Opsional. Aktivitas yang sudah tersimpan akan digunakan secara otomatis."
            icon={Footprints}
          >
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                <Info size={19} className="mt-0.5 shrink-0 text-emerald-700" />
                <div>
                  <p className="text-sm font-semibold text-emerald-900">
                    Baru mulai berlari?
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-emerald-800">
                    Kamu bisa langsung membuat rekomendasi tanpa memasukkan
                    aktivitas terlebih dahulu. Sistem akan memberikan rencana
                    latihan awal yang ringan sesuai tujuanmu.
                  </p>
                </div>
              </div>
              {rows.map((row, index) => (
                <ActivityFormCard
                  key={row.id}
                  row={row}
                  index={index}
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
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 px-4 py-3.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
              >
                <Plus size={17} />
                Tambah Sesi Lari
              </button>
              <p className="text-center text-xs text-slate-500">
                Tidak perlu menambahkan sesi jika aktivitasmu sudah tercatat
                atau kamu belum pernah berlari.
              </p>
            </div>
          </SectionCard>
          {/** STEP 02 **/}
          <SectionCard
            number="02"
            title="Fokus Latihan"
            description="Pilih tujuan utama yang ingin kamu capai."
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
                    className={`flex min-h-32 flex-col rounded-2xl border p-4 text-left transition ${
                      selected
                        ? "border-emerald-500 bg-emerald-50 shadow-sm"
                        : "border-slate-200 bg-white hover:border-emerald-200"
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
                            : "border-slate-300"
                        }`}
                      >
                        {selected && <Check size={12} />}
                      </div>
                    </div>
                    <p className="text-sm font-bold text-slate-900">
                      {option.label}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {option.detail}
                    </p>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3.5">
              <Info size={16} className="mt-0.5 shrink-0 text-slate-400" />
              <p className="text-xs leading-relaxed text-slate-500">
                Fokus latihan menentukan arah program. Untuk pengguna yang baru
                mulai, latihan akan diberikan secara bertahap meskipun memilih
                tujuan tempo atau interval.
              </p>
            </div>
          </SectionCard>
          {/** STEP 03 **/}
          <SectionCard
            number="03"
            title="Pilih Hari Latihan"
            description="Tentukan hari yang tersedia untuk menjalankan latihan."
            icon={CalendarDays}
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-800">
                    Hari yang Tersedia
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Pilih hari ketika kamu memiliki waktu untuk berlari.
                  </p>
                </div>
                <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                  {available.length} hari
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
                          : "border-slate-200 bg-slate-50 text-slate-400"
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
              <div className="flex items-start gap-2 rounded-xl bg-slate-50 p-3.5">
                <Info size={16} className="mt-0.5 shrink-0 text-slate-400" />
                <p className="text-xs leading-relaxed text-slate-500">
                  Hari yang dipilih adalah hari yang memungkinkan untuk latihan,
                  bukan berarti semuanya digunakan. Sistem akan mengatur
                  pembagian latihan dan istirahat.
                </p>
              </div>
              {available.length === 0 && (
                <p className="text-xs font-medium text-red-600">
                  Pilih minimal satu hari.
                </p>
              )}
            </div>
          </SectionCard>
          {/** SUBMIT **/}
          <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-5 sm:p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Siap Membuat Rekomendasi?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {rows.filter((row) => !isRowEmpty(row)).length} sesi baru •{" "}
                  {available.length} hari tersedia •{" "}
                  {goals.find((item) => item.value === goal)?.label}
                </p>
              </div>
              <button
                type="submit"
                disabled={loading || available.length === 0}
                className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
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
