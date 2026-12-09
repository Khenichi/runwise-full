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
  HeartPulse,
  Info,
  Leaf,
  Loader2,
  RotateCcw,
  Target,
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
type Result = {
  id: string;
  frequency: number;
  reason: string;
  days: PlanDay[];
  isInitial: boolean;
  clusterLabel: number | null;
  goal: Goal;
  availableDays: number[];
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
// =====================================================
// HELPERS
// =====================================================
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
// =====================================================
// INITIAL RECOMMENDATION
// =====================================================
// Dipakai jika data aktivitas terbaru belum mencukupi.
// Tidak menggunakan prediksi K-Means.
// Tujuan TEMPO/INTERVAL tetap diperhatikan, tetapi
// latihan intensif belum langsung diberikan.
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
      if (gap === 1) total += 10;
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
// =====================================================
// RECOMMENDATION RESULT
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
  const totalMinutes = result.days.reduce(
    (sum, day) => sum + (day.minutes || 0),
    0,
  );
  const effectiveStart = new Date(result.effectiveStart);
  const weekStart = new Date(effectiveStart);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));

  // Minggu pertama bisa parsial apabila rekomendasi dibuat di tengah minggu.
  const firstWeekSessions = result.days.filter((day) => {
    if (day.type === "REST") return false;
    const date = new Date(weekStart);
    date.setDate(date.getDate() + day.dayIndex);
    return date >= effectiveStart;
  }).length;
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
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
            <p className="text-xs font-semibold text-emerald-700">
              Kategori pola aktivitas
            </p>
            <p className="mt-1 font-bold text-slate-900">
              {result.clusterLabel === 0
                ? "Cluster 0 — Frekuensi dan volume relatif rendah"
                : result.clusterLabel === 1
                  ? "Cluster 1 — Frekuensi dan volume relatif tinggi"
                  : result.clusterLabel == null
                    ? "Rekomendasi awal — tanpa cluster"
                    : `Cluster ${result.clusterLabel}`}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              {result.clusterLabel === 0
                ? "Pada dataset penelitian, kelompok ini cenderung memiliki jeda antarsesi lebih panjang serta respons denyut jantung dan tingkat usaha lebih tinggi."
                : result.clusterLabel === 1
                  ? "Pada dataset penelitian, kelompok ini cenderung memiliki jeda antarsesi lebih pendek serta respons denyut jantung dan tingkat usaha relatif lebih rendah."
                  : "Model clustering tidak digunakan untuk rencana ini. Sistem menggunakan aturan rekomendasi awal."}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Kategori menggambarkan pola sesi latihan, bukan diagnosis atau
              tingkat kemampuan permanen.
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-500">
              Tujuan latihan
            </p>
            <p className="mt-1 font-semibold text-slate-900">
              {goals.find((item) => item.value === result.goal)?.label}
            </p>
            <p className="mt-3 text-xs font-semibold text-slate-500">
              Hari tersedia
            </p>
            <p className="mt-1 text-sm text-slate-700">
              {result.availableDays.map((day) => dayNames[day]).join(", ")}
            </p>
          </div>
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
              . Minggu pertama memiliki {firstWeekSessions} sesi terjadwal;
              target {result.frequency} sesi/minggu berlaku untuk minggu penuh.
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
// =====================================================
// MAIN PAGE
// =====================================================
export default function RecommendationPage() {
  const router = useRouter();
  const [goal, setGoal] = useState<Goal>("AEROBIC");
  const [available, setAvailable] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [loading, setLoading] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const submittingRef = useRef(false);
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
  const toggleDay = (day: number) => {
    setAvailable((current) =>
      current.includes(day)
        ? current.filter((item) => item !== day)
        : [...current, day].sort((a, b) => a - b),
    );
  };
  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (loading || submittingRef.current || available.length === 0) return;
    setShowConfirmation(true);
  }
  async function generateRecommendation() {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setShowConfirmation(false);
    setLoading(true);
    setError("");
    setResult(null);
    try {
      if (available.length === 0) {
        throw new Error("Pilih minimal satu hari latihan.");
      }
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
      const birthDate = profile.birth_date;
      const currentAge = ageOnDate(birthDate, new Date().toISOString());
      if (!Number.isInteger(currentAge) || currentAge < 18 || currentAge > 90) {
        throw new Error(
          "Versi prototipe ditujukan untuk pengguna usia 18–90 tahun.",
        );
      }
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
      const allActivities = [...history].sort(
        (a, b) => Date.parse(a.start_time) - Date.parse(b.start_time),
      );
      const now = Date.now();
      const cutoff = now - 7 * DAY_MS;
      const recentActivities = allActivities.filter((row) => {
        const time = Date.parse(row.start_time);
        return time >= cutoff && time <= now && isValidActivity(row);
      });
      let plan: PlanResult;
      let isInitial = true;
      let clusterLabel: number | null = null;
      let modelVersion = "rule-based-initial";
      let modelFeatures: Record<string, number> | null = null;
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
      const publicReason = [
        plan.reason,
        !isInitial
          ? `Analisis menggunakan ${recentActivities.length} sesi lari terbaru. Frekuensi yang disarankan adalah ${plan.frequency} sesi per minggu dengan ${available.length} hari tersedia.`
          : "",
        (goal === "TEMPO" || goal === "INTERVAL") &&
        plan.days.some(
          (day) => day.type === "EASY" || day.type === "LONG_EASY",
        ) &&
        !plan.days.some((day) => day.type === goal)
          ? "Walaupun tujuanmu adalah tempo atau interval, jadwal saat ini belum memuat sesi tersebut. Easy run digunakan sebagai latihan dasar dengan intensitas ringan. Tujuan latihan bukan jaminan bahwa jenis latihan intensif langsung diberikan."
          : "",
      ]
        .filter(Boolean)
        .join(" ");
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
      const linkedIds = [
        ...recentActivities
          .map((row) => row.activity_id)
          .filter((id): id is string => Boolean(id)),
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
      const effectiveDate = new Date(recommendation.created_at);
      effectiveDate.setHours(0, 0, 0, 0);
      effectiveDate.setDate(effectiveDate.getDate() + 1);
      setResult({
        id: recommendation.recommendation_id,
        frequency: plan.frequency,
        reason: publicReason,
        days: plan.days,
        isInitial,
        clusterLabel,
        goal,
        availableDays: [...available],
        effectiveStart: effectiveDate.toISOString(),
      });
    } catch (err) {
      console.error(err);
      setError(
        err instanceof Error ? err.message : "Gagal membuat rekomendasi.",
      );
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  }
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <PageHeader
        title="Rekomendasi Latihan"
        description="Dapatkan rekomendasi frekuensi dan jadwal latihan mingguan sesuai kebutuhanmu."
      />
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
      {showConfirmation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setShowConfirmation(false)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setShowConfirmation(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-center gap-3">
              <div className="rounded-xl bg-amber-50 p-3 text-amber-600">
                <AlertCircle size={24} />
              </div>
              <div>
                <h2
                  id="confirm-title"
                  className="text-lg font-bold text-slate-900"
                >
                  Buat Rekomendasi Baru?
                </h2>
                <p className="text-xs text-slate-500">
                  Periksa pilihanmu sebelum melanjutkan.
                </p>
              </div>
            </div>
            <div className="space-y-4 rounded-xl bg-slate-50 p-4">
              <div>
                <p className="text-xs font-semibold text-slate-500">
                  Tujuan latihan
                </p>
                <p className="mt-1 font-bold text-slate-900">
                  {goals.find((item) => item.value === goal)?.label}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {goals.find((item) => item.value === goal)?.detail}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500">
                  Hari tersedia ({available.length} hari)
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {available.map((day) => (
                    <span
                      key={day}
                      className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800"
                    >
                      {dayNames[day]}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500">
                  Sumber data aktivitas
                </p>
                <p className="mt-1 text-sm text-slate-800">Histori tersimpan</p>
                <p className="mt-1 text-xs text-slate-500">
                  Histori tersimpan digunakan otomatis.
                </p>
              </div>
            </div>
            <p className="my-4 text-sm leading-relaxed text-slate-600">
              Rencana baru berlaku mulai besok. Histori aktivitas dan
              rekomendasi sebelumnya tetap tersimpan. Hari yang tersedia belum
              tentu semuanya menjadi hari latihan.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                autoFocus
                type="button"
                onClick={() => setShowConfirmation(false)}
                className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void generateRecommendation()}
                disabled={loading}
                className="flex-1 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
              >
                Ya, Buat Rekomendasi
              </button>
            </div>
          </section>
        </div>
      )}
      {result ? (
        <RecommendationResult
          result={result}
          onReset={() => {
            setResult(null);
            setError("");
          }}
          onTracking={() => router.push("/tracking")}
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <SectionCard
            number="01"
            title="Riwayat Sesi Lari"
            description="Aktivitas tersimpan digunakan otomatis."
            icon={Footprints}
          >
            <div className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
              Sistem menggunakan histori aktivitas yang sudah tercatat. Jika
              data terbaru belum mencukupi, sistem memberikan rekomendasi awal.
              Untuk mencatat sesi baru, gunakan Tracking.
            </div>
            <button
              type="button"
              onClick={() => router.push("/tracking")}
              className="mt-3 rounded-xl border border-emerald-200 px-4 py-2 text-sm font-semibold text-emerald-700"
            >
              Buka Tracking
            </button>
          </SectionCard>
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
          <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-5 sm:p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Siap Membuat Rekomendasi?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Histori otomatis • {available.length} hari tersedia •{" "}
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
