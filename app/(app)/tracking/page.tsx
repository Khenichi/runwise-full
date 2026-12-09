"use client";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Footprints,
  Gauge,
  Info,
  Loader2,
  Plus,
  Route,
  Target,
  X,
} from "lucide-react";
import PageHeader from "@/components/PageHeader";
import { supabase } from "@/lib/supabase";
import type { Goal, PlanDay } from "@/lib/runwise-engine";
import { ageOnDate } from "@/lib/hr-preprocessing";
//  =====================================================
//  TYPES
//  =====================================================
type Recommendation = {
  recommendation_id: string;
  recommended_frequency_per_week: number;
  training_goal: Goal | null;
  training_plan: PlanDay[] | null;
  recommendation_reason: string | null;
  created_at: string;
};
type RunningActivity = {
  activity_id: string;
  start_time: string;
  distance_km: number;
  duration_min: number;
  pace_min_per_km: number;
  average_hr: number | null;
  peak_hr: number | null;
  calories: number | null;
  rpe: number | null;
  recommendation_id: string | null;
  planned_date: string | null;
};
type ActivityForm = {
  startTime: string;
  distance: string;
  duration: string;
  averageHr: string;
  peakHr: string;
  calories: string;
  rpe: number;
  plannedDate: string;
};
type PlannedSession = {
  date: Date;
  dateKey: string;
  plan: PlanDay;
  recommendationId: string;
  completedBy: RunningActivity | null;
};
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
//  =====================================================
//  DATE HELPERS
//  =====================================================
function startOfDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}
function startOfWeek(date: Date): Date {
  const result = startOfDay(date);
  result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
  return result;
}
function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

// Satu aturan untuk Recommendation dan Tracking: aktif mulai besok (tanggal lokal).
function recommendationStart(rec: Recommendation): Date {
  return addDays(startOfDay(new Date(rec.created_at)), 1);
}

// Pilih rencana yang sudah berlaku pada tanggal kalender yang dimaksud.
// Jika ada dua rekomendasi dibuat pada hari yang sama, gunakan yang terbaru.
function recommendationOn(
  date: Date,
  recommendations: Recommendation[],
): Recommendation | null {
  const day = startOfDay(date);
  return (
    recommendations.find((item) => recommendationStart(item) <= day) || null
  );
}

function planDays(rec: Recommendation | null | undefined): PlanDay[] {
  return rec && Array.isArray(rec.training_plan) ? rec.training_plan : [];
}
function sameDate(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}
function dateKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-` +
    `${pad(date.getMonth() + 1)}-` +
    `${pad(date.getDate())}`
  );
}
function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${dateKey(date)}T` +
    `${pad(date.getHours())}:` +
    `${pad(date.getMinutes())}`
  );
}
function formatDate(date: Date): string {
  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
function formatLongDate(date: Date): string {
  return date.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
function formatTime(date: Date): string {
  return date.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
}
function formatPace(distance: number, duration: number): string {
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
function makeEmptyForm(date = new Date(), plannedDate = ""): ActivityForm {
  return {
    startTime: toLocalInput(date),
    distance: "",
    duration: "",
    averageHr: "",
    peakHr: "",
    calories: "",
    rpe: 5,
    plannedDate,
  };
}
function rpeLabel(rpe: number): string {
  if (rpe <= 2) return "Sangat ringan";
  if (rpe <= 4) return "Ringan";
  if (rpe <= 6) return "Sedang";
  if (rpe <= 8) return "Berat";
  return "Sangat berat";
}
//  =====================================================
//  ACTIVITY MODAL
//  =====================================================
function ActivityModal({
  form,
  setForm,
  saving,
  error,
  pendingSessions,
  onClose,
  onSubmit,
}: {
  form: ActivityForm;
  setForm: (form: ActivityForm) => void;
  saving: boolean;
  error: string;
  pendingSessions: PlannedSession[];
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
}) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
  const inputClass =
    "mt-2 h-11 w-full rounded-xl border border-slate-200 " +
    "bg-white px-3 text-sm text-slate-800 outline-none " +
    "focus:border-emerald-500";
  const update = (field: keyof ActivityForm, value: string | number) => {
    setForm({
      ...form,
      [field]: value,
    });
  };
  const pace = formatPace(Number(form.distance), Number(form.duration));
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-5">
      <button
        type="button"
        aria-label="Tutup modal"
        className="absolute inset-0"
        onClick={() => {
          if (!saving) onClose();
        }}
      />
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Catat hasil latihan"
        onSubmit={onSubmit}
        className="relative flex max-h-[100dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-h-[90dvh] sm:max-w-xl sm:rounded-2xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Catat Hasil Latihan
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Isi hasil latihan yang benar-benar dilakukan.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
          >
            <X size={20} />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700"
            >
              <AlertCircle size={16} className="shrink-0" />
              {error}
            </div>
          )}
          <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
            <label className="block text-sm font-semibold text-slate-900">
              Aktivitas ini untuk jadwal apa?
            </label>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Pilih jadwal yang ingin diselesaikan. Jika kamu berlari di luar
              rencana, pilih aktivitas tambahan.
            </p>
            <select
              value={form.plannedDate}
              onChange={(event) => update("plannedDate", event.target.value)}
              className="mt-3 h-11 w-full rounded-xl border border-emerald-200 bg-white px-3 text-sm text-slate-800 outline-none"
            >
              <option value="">Aktivitas tambahan / bebas</option>
              {pendingSessions.map((session) => (
                <option key={session.dateKey} value={session.dateKey}>
                  {formatDate(session.date)} —{" "}
                  {TRAINING_TYPES[session.plan.type] || session.plan.type}
                </option>
              ))}
            </select>
            {form.plannedDate && (
              <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-emerald-800">
                <Info size={15} className="shrink-0" />
                Tanggal aktivitas boleh berbeda dari jadwal. Jadwal yang dipilih
                akan ditandai selesai setelah hasil disimpan.
              </p>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="text-xs font-semibold text-slate-600">
                Tanggal & Waktu Aktual
              </span>
              <input
                required
                type="datetime-local"
                value={form.startTime}
                onChange={(event) => update("startTime", event.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">
                Jarak (km)
              </span>
              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                placeholder="5.00"
                value={form.distance}
                onChange={(event) => update("distance", event.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">
                Durasi (menit)
              </span>
              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                placeholder="30"
                value={form.duration}
                onChange={(event) => update("duration", event.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">
                Average HR (bpm)
              </span>
              <input
                required
                type="number"
                min="35"
                max="240"
                step="1"
                placeholder="145"
                value={form.averageHr}
                onChange={(event) => update("averageHr", event.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">
                Maximum HR (bpm)
              </span>
              <input
                required
                type="number"
                min="35"
                max="240"
                step="1"
                placeholder="170"
                value={form.peakHr}
                onChange={(event) => update("peakHr", event.target.value)}
                className={inputClass}
              />
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-semibold text-slate-600">
              Kalori terbakar (kcal) — opsional
            </span>
            <input
              type="number"
              min="0"
              max="2147483647"
              step="1"
              placeholder="Contoh: 250"
              value={form.calories}
              onChange={(event) => update("calories", event.target.value)}
              className={inputClass}
            />
            <p className="mt-1 text-xs text-slate-500">
              Isi berdasarkan catatan smartwatch jika tersedia.
            </p>
          </label>
          <div className="rounded-xl bg-slate-50 p-4">
            <div className="mb-4 flex items-center justify-between">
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
              onChange={(event) => update("rpe", Number(event.target.value))}
              className="w-full accent-emerald-600"
            />
            <p className="mt-2 text-center text-xs text-slate-500">
              {rpeLabel(form.rpe)}
            </p>
          </div>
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
        <div
          className="flex shrink-0 gap-3 border-t border-slate-100 bg-white px-5 pt-4"
          style={{
            paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))",
          }}
        >
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Menyimpan...
              </>
            ) : (
              <>
                <Check size={16} />
                Simpan Hasil
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
//  =====================================================
//  MAIN PAGE
//  =====================================================
export default function TrackingPage() {
  const router = useRouter();
  const [rec, setRec] = useState<Recommendation | null>(null);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  // Hanya aktivitas aktual pada rentang Senin–Minggu yang ditampilkan.
  const [activities, setActivities] = useState<RunningActivity[]>([]);
  // Aktivitas penyelesaian jadwal bisa dilakukan di minggu lain.
  const [linkedActivities, setLinkedActivities] = useState<RunningActivity[]>(
    [],
  );
  const [weekStart, setWeekStart] = useState<Date | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [formError, setFormError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ActivityForm>(makeEmptyForm());
  const reload = useCallback(async (requestedWeek?: Date) => {
    setLoading(true);
    setError("");

    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) {
        throw new Error("Silakan login kembali.");
      }
      const userId = auth.user.id;
      const today = new Date();
      // Seluruh riwayat rekomendasi diperlukan agar pergantian pertengahan minggu
      // tidak menimpa jadwal Senin–Rabu yang berasal dari rekomendasi sebelumnya.
      const { data: recommendationData, error: recError } = await supabase
        .from("recommendation")
        .select(
          "recommendation_id,recommended_frequency_per_week," +
            "training_goal,training_plan,recommendation_reason,created_at",
        )
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (recError) throw recError;

      const allRecommendations = (recommendationData ??
        []) as unknown as Recommendation[];
      const latest = allRecommendations[0] || null;
      const latestStart = latest ? recommendationStart(latest) : null;
      // Setelah membuat rekomendasi pada Minggu, tampilkan minggu depan
      // jika rekomendasi barunya baru berlaku Senin.
      const defaultDate =
        latestStart && latestStart > today ? latestStart : today;
      const selectedWeek = startOfWeek(requestedWeek || defaultDate);
      const end = addDays(selectedWeek, 7);

      // Pisahkan tanggal aktual dari tanggal jadwal. Perbedaan ini penting:
      // aktivitas Kamis dapat menyelesaikan jadwal Rabu.
      const [actualResult, plannedResult] = await Promise.all([
        supabase
          .from("running_activity")
          .select(
            "activity_id,start_time,distance_km,duration_min," +
              "pace_min_per_km,average_hr,peak_hr,rpe,recommendation_id,planned_date,calories",
          )
          .eq("user_id", userId)
          .gte("start_time", selectedWeek.toISOString())
          .lt("start_time", end.toISOString())
          .order("start_time", { ascending: true })
          .limit(1000),
        supabase
          .from("running_activity")
          .select(
            "activity_id,start_time,distance_km,duration_min," +
              "pace_min_per_km,average_hr,peak_hr,rpe,recommendation_id,planned_date,calories",
          )
          .eq("user_id", userId)
          .gte("planned_date", dateKey(selectedWeek))
          .lt("planned_date", dateKey(end))
          .limit(1000),
      ]);
      if (actualResult.error) throw actualResult.error;
      if (plannedResult.error) throw plannedResult.error;

      setRec(latest);
      setRecommendations(allRecommendations);
      setActivities((actualResult.data ?? []) as unknown as RunningActivity[]);
      setLinkedActivities(
        (plannedResult.data ?? []) as unknown as RunningActivity[],
      );
      setWeekStart(selectedWeek);
      setNow(today);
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
  function changeWeek(direction: number) {
    if (!weekStart || loading) return;
    const next = addDays(weekStart, direction * 7);
    // Bisa melihat minggu lampau dan satu minggu depan untuk preview jadwal.
    if (next > addDays(startOfWeek(new Date()), 7)) return;
    void reload(next);
  }
  const today = now || new Date();
  const weekEnd = weekStart ? addDays(weekStart, 6) : null;
  const isCurrentWeek =
    weekStart !== null && sameDate(weekStart, startOfWeek(today));

  const todaysRecommendation = recommendationOn(today, recommendations);
  const todayIndex = (today.getDay() + 6) % 7;
  const todayPlan = planDays(todaysRecommendation).find(
    (day) => day.dayIndex === todayIndex,
  );

  // Rekomendasi yang berlaku dipilih per tanggal, bukan satu ID untuk
  // seluruh minggu. Dengan demikian perubahan rekomendasi pada Rabu tidak
  // mengubah progres Senin–Rabu.
  const sessions: PlannedSession[] = weekStart
    ? Array.from({ length: 7 }, (_, dayIndex) => {
        const date = addDays(weekStart, dayIndex);
        const applicable = recommendationOn(date, recommendations);
        const planDay = planDays(applicable).find(
          (day) => day.dayIndex === dayIndex && day.type !== "REST",
        );
        if (!applicable || !planDay) return null;
        const key = dateKey(date);
        const completedBy =
          linkedActivities.find(
            (activity) =>
              activity.recommendation_id === applicable.recommendation_id &&
              activity.planned_date === key,
          ) || null;
        return {
          date,
          dateKey: key,
          plan: planDay,
          recommendationId: applicable.recommendation_id,
          completedBy,
        };
      }).filter((item): item is PlannedSession => item !== null)
    : [];

  const completedSessions = sessions.filter((session) =>
    Boolean(session.completedBy),
  ).length;
  // Jadwal di akhir minggu juga bisa diselesaikan lebih awal
  // jika latihan aktual dimajukan (reschedule).
  const pendingSessions = sessions.filter((session) => !session.completedBy);
  const totalActivities = activities.length;
  // Aktivitas yang dihubungkan ke rekomendasi lama tetap disebut sesuai rencana.
  const additionalActivities = activities.filter(
    (activity) => !activity.recommendation_id || !activity.planned_date,
  ).length;
  const completion = sessions.length
    ? Math.round((completedSessions / sessions.length) * 100)
    : 0;
  const totalDistance = activities.reduce(
    (sum, activity) => sum + Number(activity.distance_km || 0),
    0,
  );
  const totalDuration = activities.reduce(
    (sum, activity) => sum + Number(activity.duration_min || 0),
    0,
  );
  const activeDays = new Set(
    activities.map((activity) => dateKey(new Date(activity.start_time))),
  ).size;
  const todayActivities = activities.filter((activity) =>
    sameDate(new Date(activity.start_time), today),
  );
  const todaySession = sessions.find((session) =>
    sameDate(session.date, today),
  );
  const goalForWeek = weekEnd
    ? recommendationOn(weekEnd, recommendations)
    : null;
  const recommendedGoals = new Set(
    Array.from({ length: 7 }, (_, index) =>
      weekStart
        ? recommendationOn(addDays(weekStart, index), recommendations)
            ?.training_goal
        : null,
    ).filter(Boolean),
  );
  const goalLabel =
    recommendedGoals.size > 1
      ? "Beberapa fokus latihan"
      : goalForWeek?.training_goal
        ? GOAL_NAMES[goalForWeek.training_goal] || goalForWeek.training_goal
        : "Belum ada jadwal aktif";
  const upcomingStart = rec ? recommendationStart(rec) : null;
  function openActivityForm(date?: Date, plannedDate = "") {
    const current = new Date();
    let selected = current;
    if (date && !sameDate(date, current)) {
      selected = new Date(date);
      selected.setHours(12, 0, 0, 0);
    }
    setForm(makeEmptyForm(selected, plannedDate));
    setFormError("");
    setNotice("");
    setShowForm(true);
  }
  function closeForm() {
    if (saving) return;
    setShowForm(false);
    setFormError("");
    setForm(makeEmptyForm());
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFormError("");
    try {
      if (!weekStart) {
        throw new Error("Minggu tracking belum siap.");
      }
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) {
        throw new Error("Silakan login kembali.");
      }
      const userId = auth.user.id;
      const date = new Date(form.startTime);
      const distance = Number(form.distance);
      const duration = Number(form.duration);
      const average = Number(form.averageHr);
      const peak = Number(form.peakHr);
      const calories =
        form.calories.trim() === "" ? null : Number(form.calories);
      if (
        calories !== null &&
        (!Number.isInteger(calories) || calories < 0 || calories > 2147483647)
      ) {
        throw new Error(
          "Kalori harus berupa bilangan bulat non-negatif yang valid.",
        );
      }
      if (
        !form.startTime ||
        Number.isNaN(date.getTime()) ||
        date.getTime() > Date.now()
      ) {
        throw new Error(
          "Tanggal aktivitas tidak valid atau berada di masa depan.",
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
        peak < average ||
        peak > 240
      ) {
        throw new Error("Data detak jantung tidak valid.");
      }
      if (!Number.isInteger(form.rpe) || form.rpe < 1 || form.rpe > 10) {
        throw new Error("RPE harus antara 1–10.");
      }
      let linkedRecommendationId: string | null = null;
      let linkedPlannedDate: string | null = null;
      if (form.plannedDate) {
        const selectedSession = pendingSessions.find(
          (session) => session.dateKey === form.plannedDate,
        );
        if (!selectedSession) {
          throw new Error(
            "Jadwal yang dipilih sudah selesai atau tidak tersedia.",
          );
        }
        const selectedRecommendation = recommendations.find(
          (item) => item.recommendation_id === selectedSession.recommendationId,
        );
        if (!selectedRecommendation) {
          throw new Error("Rekomendasi untuk jadwal ini tidak ditemukan.");
        }
        if (startOfDay(date) < recommendationStart(selectedRecommendation)) {
          throw new Error(
            "Aktivitas sebelum rekomendasi berlaku tidak dapat menyelesaikan jadwal tersebut. Pilih aktivitas tambahan.",
          );
        }
        // Jangan menandai satu jadwal selesai dua kali dari dua tab/device.
        const { data: alreadyCompleted, error: completedError } = await supabase
          .from("running_activity")
          .select("activity_id")
          .eq("user_id", userId)
          .eq("recommendation_id", selectedSession.recommendationId)
          .eq("planned_date", selectedSession.dateKey)
          .limit(1);
        if (completedError) throw completedError;
        if (alreadyCompleted?.length) {
          throw new Error("Jadwal tersebut sudah selesai. Muat ulang halaman.");
        }
        linkedRecommendationId = selectedSession.recommendationId;
        linkedPlannedDate = selectedSession.dateKey;
      }
      const { data: duplicate, error: duplicateError } = await supabase
        .from("running_activity")
        .select("activity_id")
        .eq("user_id", userId)
        .eq("start_time", date.toISOString())
        .limit(1);
      if (duplicateError) {
        throw duplicateError;
      }
      if (duplicate?.length) {
        throw new Error("Aktivitas pada waktu tersebut sudah tercatat.");
      }
      const { data: profile, error: profileError } = await supabase
        .from("users")
        .select("birth_date")
        .eq("user_id", userId)
        .single();
      if (profileError || !profile?.birth_date) {
        throw new Error("Tanggal lahir tidak ditemukan pada profil.");
      }
      const age = ageOnDate(profile.birth_date, date.toISOString());
      if (!Number.isInteger(age) || age < 18 || age > 90) {
        throw new Error("Usia tidak valid untuk prototipe.");
      }
      const { error: insertError } = await supabase
        .from("running_activity")
        .insert({
          user_id: userId,
          start_time: date.toISOString(),
          distance_km: distance,
          duration_min: duration,
          pace_min_per_km: Number((duration / distance).toFixed(4)),
          average_hr: average,
          peak_hr: peak,
          calories,
          rpe: form.rpe,
          age_years: age,
          recommendation_id: linkedRecommendationId,
          planned_date: linkedPlannedDate,
        });
      if (insertError) {
        if (insertError.code === "23505") {
          throw new Error(
            "Aktivitas atau jadwal ini sudah tercatat. Muat ulang halaman.",
          );
        }
        throw insertError;
      }
      setShowForm(false);
      setForm(makeEmptyForm());
      // Buka minggu dari tanggal aktual. Status penyelesaian jadwal pada
      // minggu lain tetap akan ditemukan melalui planned_date saat dibuka.
      await reload(startOfWeek(date));
      setNotice(
        linkedPlannedDate
          ? "Hasil latihan berhasil disimpan dan jadwal ditandai selesai."
          : "Aktivitas tambahan berhasil disimpan.",
      );
    } catch (err) {
      console.error(err);
      setFormError(
        err instanceof Error ? err.message : "Gagal menyimpan aktivitas.",
      );
    } finally {
      setSaving(false);
    }
  }
  if (loading && !rec) {
    return (
      <div className="mx-auto max-w-6xl space-y-5">
        <PageHeader
          title="Tracking Latihan"
          description="Pantau jadwal dan hasil latihanmu."
        />
        <div className="flex min-h-72 items-center justify-center rounded-2xl border border-slate-200 bg-white">
          <Loader2 size={22} className="animate-spin text-emerald-600" />
        </div>
      </div>
    );
  }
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
          <CalendarDays size={36} className="text-emerald-600" />
          <h2 className="mt-5 text-lg font-bold text-slate-900">
            Belum Ada Rencana Latihan
          </h2>
          <p className="mt-2 max-w-sm text-sm text-slate-500">
            Kamu bisa mencatat aktivitas tanpa rencana latihan. Buat rekomendasi
            kapan saja.
          </p>
          <button
            type="button"
            disabled={!weekStart || loading}
            onClick={() => openActivityForm()}
            className="mt-5 rounded-xl border border-emerald-200 px-5 py-3 text-sm font-semibold text-emerald-700 disabled:opacity-50"
          >
            Tambah Aktivitas
          </button>
          <button
            type="button"
            onClick={() => router.push("/recommendation")}
            className="mt-6 flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white"
          >
            Buat Rekomendasi
            <ArrowRight size={16} />
          </button>
        </div>
        {notice && (
          <p
            role="status"
            className="rounded-xl bg-emerald-50 p-4 text-emerald-700"
          >
            {notice}
          </p>
        )}
        {showForm && (
          <ActivityModal
            form={form}
            setForm={setForm}
            saving={saving}
            error={formError}
            pendingSessions={[]}
            onClose={closeForm}
            onSubmit={save}
          />
        )}
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-12">
      <PageHeader
        title="Tracking Latihan"
        description="Pantau jadwal, catat hasil aktual, dan lihat perkembangan latihanmu."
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
          className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700"
        >
          <CheckCircle2 size={18} className="shrink-0" />
          {notice}
        </div>
      )}
      <section className="rounded-2xl bg-slate-900 p-6 text-white sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
            Weekly Progress
          </span>
          <span className="text-xs text-slate-300">
            {weekStart && weekEnd
              ? `${formatDate(weekStart)} – ${formatDate(weekEnd)}`
              : "—"}
          </span>
        </div>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-sm text-slate-300">Jadwal Latihan Selesai</p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-5xl font-bold tabular-nums">
                {completedSessions}
              </span>
              <span className="text-lg text-slate-300">
                / {sessions.length} sesi
              </span>
            </div>
            <p className="mt-3 text-sm text-slate-300">
              {sessions.length === 0
                ? upcomingStart && upcomingStart > today
                  ? `Rekomendasi terbaru mulai ${formatDate(upcomingStart)}.`
                  : "Tidak ada sesi terjadwal pada minggu ini."
                : completedSessions === sessions.length
                  ? "Semua jadwal minggu ini selesai!"
                  : `${sessions.length - completedSessions} jadwal minggu ini belum selesai.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="rounded-lg bg-white/10 px-3 py-2 text-xs text-slate-200">
              {goalLabel}
            </span>
            <span className="rounded-lg bg-white/10 px-3 py-2 text-xs text-slate-200">
              {totalActivities} sesi lari tercatat minggu ini
            </span>
          </div>
        </div>
        <div className="mt-7">
          <div className="mb-2 flex justify-between text-xs">
            <span className="text-slate-300">Penyelesaian Jadwal</span>
            <span className="font-semibold">{completion}%</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-500"
              style={{
                width: `${completion}%`,
              }}
            />
          </div>
        </div>
      </section>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          {
            label: "Aktivitas Aktual",
            value: totalActivities,
            unit: "sesi",
            icon: Footprints,
          },
          {
            label: "Hari Aktif",
            value: activeDays,
            unit: "hari",
            icon: CalendarDays,
          },
          {
            label: "Total Jarak",
            value: totalDistance.toFixed(2),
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
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <Icon size={19} className="text-emerald-600" />
              <p className="mt-3 text-xs text-slate-500">{item.label}</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {item.value}
                <span className="ml-1 text-xs font-normal text-slate-500">
                  {item.unit}
                </span>
              </p>
            </div>
          );
        })}
      </div>
      {isCurrentWeek && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Activity size={20} />
            </div>
            <div>
              <h2 className="font-bold text-slate-900">Latihan Hari Ini</h2>
              <p className="mt-1 text-xs text-slate-500">
                {formatLongDate(today)}
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-4 rounded-xl bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold text-slate-900">
                {todaySession?.completedBy
                  ? "Jadwal Hari Ini Selesai"
                  : todayPlan && todayPlan.type !== "REST"
                    ? TRAINING_TYPES[todayPlan.type] || todayPlan.type
                    : todaysRecommendation
                      ? "Hari Istirahat"
                      : upcomingStart && upcomingStart > today
                        ? `Jadwal baru mulai ${formatDate(upcomingStart)}`
                        : "Belum Ada Jadwal Aktif"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {todayActivities.length > 0
                  ? `${todayActivities.length} sesi lari tercatat hari ini.`
                  : todayPlan && todayPlan.type !== "REST"
                    ? `${todayPlan.minutes || 0} menit sesuai rencana.`
                    : "Tidak ada latihan terjadwal hari ini."}
              </p>
            </div>
            {isCurrentWeek && (
              <button
                type="button"
                onClick={() =>
                  openActivityForm(
                    today,
                    todaySession && !todaySession.completedBy
                      ? todaySession.dateKey
                      : "",
                  )
                }
                className="flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <Plus size={17} />
                Catat Aktivitas
              </button>
            )}
          </div>
        </section>
      )}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CalendarDays size={21} className="text-emerald-600" />
            <div>
              <h2 className="font-bold text-slate-900">Jadwal Mingguan</h2>
              <p className="mt-1 text-xs text-slate-500">
                Jadwal dan penyelesaian latihan
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={loading || !weekStart}
              onClick={() => changeWeek(-1)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:opacity-30"
              aria-label="Minggu sebelumnya"
            >
              <ArrowLeft size={17} />
            </button>
            <button
              type="button"
              disabled={
                loading ||
                !weekStart ||
                weekStart >= addDays(startOfWeek(today), 7)
              }
              onClick={() => changeWeek(1)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:opacity-30"
              aria-label="Minggu berikutnya"
            >
              <ArrowRight size={17} />
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {Array.from({ length: 7 }, (_, index) => {
            const date = addDays(weekStart || today, index);
            const recForDate = recommendationOn(date, recommendations);
            const scheduled = planDays(recForDate).find(
              (day) => day.dayIndex === index,
            );
            const session = sessions.find(
              (item) => item.dateKey === dateKey(date),
            );
            const completed = session?.completedBy || null;
            const actualOnDate = activities.filter((activity) =>
              sameDate(new Date(activity.start_time), date),
            );
            const training = scheduled && scheduled.type !== "REST";
            const future = startOfDay(date) > startOfDay(today);
            const canRecord = !future;
            const isToday = sameDate(date, today);
            return (
              <div
                key={index}
                className={`flex min-h-48 flex-col rounded-xl border p-3 ${
                  completed
                    ? "border-emerald-300 bg-emerald-50"
                    : training
                      ? "border-emerald-100 bg-emerald-50/40"
                      : "border-slate-200 bg-slate-50"
                } ${isToday ? "ring-2 ring-emerald-500 ring-offset-1" : ""}`}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold text-slate-500">
                      {SHORT_DAYS[index]}
                    </p>
                    <p className="mt-1 text-xl font-bold text-slate-900">
                      {date.getDate()}
                    </p>
                  </div>
                  {completed ? (
                    <CheckCircle2 size={19} className="text-emerald-600" />
                  ) : (
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                  )}
                </div>
                <div className="mt-4 flex-1">
                  <p className="text-xs font-semibold text-slate-800">
                    {scheduled
                      ? TRAINING_TYPES[scheduled.type] || scheduled.type
                      : recForDate
                        ? "Istirahat"
                        : "Belum ada jadwal"}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {scheduled?.minutes ? `${scheduled.minutes} menit` : "—"}
                  </p>
                  {actualOnDate.length > 0 && (
                    <div className="mt-3 space-y-1 text-[11px] text-slate-600">
                      <p className="font-semibold">
                        {actualOnDate.length} sesi lari tercatat
                      </p>
                      {actualOnDate.map((activity) => (
                        <p key={activity.activity_id}>
                          {Number(activity.distance_km).toFixed(2)} km ·{" "}
                          {activity.duration_min} menit
                        </p>
                      ))}
                    </div>
                  )}
                </div>
                <div className="mt-3 border-t border-slate-200 pt-3">
                  {completed ? (
                    <p className="text-[11px] font-semibold text-emerald-700">
                      <Check size={12} className="mr-1 inline" />
                      Selesai
                    </p>
                  ) : canRecord ? (
                    <button
                      type="button"
                      onClick={() =>
                        openActivityForm(
                          date,
                          session && !session.completedBy
                            ? session.dateKey
                            : "",
                        )
                      }
                      className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700"
                    >
                      <Plus size={12} />
                      {training && session ? "Catat hasil" : "Tambah aktivitas"}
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
        <p className="mt-5 flex items-start gap-2 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-500">
          <Info size={15} className="shrink-0" />
          Jadwal selesai hanya jika aktivitas dihubungkan ke jadwal tersebut.
          Aktivitas tambahan tetap tersimpan sebagai latihan aktual, tanpa
          menyelesaikan jadwal lain.
        </p>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Plus size={20} />
            </div>
            <div>
              <h2 className="font-bold text-slate-900">Aktivitas Tambahan</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Lari di luar jadwal atau ingin mencatat latihan bebas? Aktivitas
                tetap masuk ke riwayat.
              </p>
              <p className="mt-2 text-xs font-semibold text-slate-600">
                {additionalActivities} aktivitas bebas minggu ini (tidak
                terhubung ke jadwal)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openActivityForm(today)}
            className="flex shrink-0 items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700 disabled:opacity-50"
          >
            <Plus size={16} />
            Tambah Aktivitas
          </button>
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Activity size={21} className="text-emerald-600" />
            <div>
              <h2 className="font-bold text-slate-900">Riwayat Latihan</h2>
              <p className="mt-1 text-xs text-slate-500">
                Catatan sesi lari berdasarkan tanggal aktual, bukan jumlah
                rekomendasi
              </p>
            </div>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
            {activities.length} sesi
          </span>
        </div>
        {activities.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
            <Footprints size={28} className="mx-auto text-slate-400" />
            <p className="mt-3 text-sm font-semibold text-slate-700">
              Belum Ada Latihan Tercatat
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Catat latihan yang sudah dilakukan untuk mengisi riwayat.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {[...activities].reverse().map((activity) => {
              const date = new Date(activity.start_time);
              const linked = Boolean(
                activity.recommendation_id && activity.planned_date,
              );
              const rescheduled =
                linked && activity.planned_date !== dateKey(date);
              return (
                <div
                  key={activity.activity_id}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {formatLongDate(date)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {formatTime(date)}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                        linked
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {linked ? "Sesuai rencana" : "Aktivitas tambahan"}
                    </span>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-600">
                    <span>
                      <strong className="text-slate-900">
                        {Number(activity.distance_km).toFixed(2)}
                      </strong>{" "}
                      km
                    </span>
                    <span>{activity.duration_min} menit</span>
                    <span>
                      {formatPace(activity.distance_km, activity.duration_min)}{" "}
                      /km
                    </span>
                    <span>HR {activity.average_hr ?? "—"}</span>
                    <span>RPE {activity.rpe ?? "—"}</span>
                    <span>
                      Kalori:{" "}
                      {activity.calories == null
                        ? "—"
                        : `${activity.calories} kcal`}
                    </span>
                  </div>
                  {rescheduled && (
                    <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      <CalendarDays size={13} className="mr-1 inline" />
                      Pengganti jadwal{" "}
                      {formatDate(
                        new Date(`${activity.planned_date}T12:00:00`),
                      )}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-3 flex items-center gap-2">
          <Target size={19} className="text-emerald-600" />
          <h2 className="font-bold text-slate-900">Dasar Rekomendasi</h2>
        </div>
        <p className="text-sm leading-7 text-slate-600">
          {goalForWeek?.recommendation_reason ||
            "Belum ada rekomendasi yang berlaku pada akhir minggu yang dipilih. Riwayat aktivitas tetap bisa dilihat."}
        </p>
      </section>
      <section className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-bold text-slate-900">
              Ingin Membuat Rekomendasi Baru?
            </h2>
            <p className="mt-2 max-w-xl text-xs leading-relaxed text-slate-600">
              Aktivitas aktual yang kamu catat akan digunakan sebagai riwayat
              latihan untuk rekomendasi berikutnya. Kamu bebas membuat
              rekomendasi kapan saja, tanpa kewajiban setiap minggu.
            </p>
          </div>
          <button
            type="button"
            onClick={() => router.push("/recommendation")}
            className="flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Buat Rekomendasi Baru
            <ArrowRight size={16} />
          </button>
        </div>
      </section>
      {showForm && (
        <ActivityModal
          form={form}
          setForm={setForm}
          saving={saving}
          error={formError}
          pendingSessions={pendingSessions}
          onClose={closeForm}
          onSubmit={save}
        />
      )}
    </div>
  );
}
