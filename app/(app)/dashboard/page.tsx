"use client";

import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import PageHeader from "@/components/PageHeader";
import StatCard from "@/components/StatCard";
import DistanceChart, { type DistancePoint } from "@/components/DistanceChart";
import { supabase } from "@/lib/supabase";
import { formatDateId, getAge } from "@/lib/date";
import {
  Activity,
  CalendarDays,
  Clock3,
  Footprints,
  MapPin,
  Target,
  TrendingUp,
  UserRound,
} from "lucide-react";

// =====================================================
// TYPES
// =====================================================

type Profile = {
  user_id: string;
  name: string;
  birth_date: string;
  gender: string;
  height_cm: number | string;
  weight_kg: number | string;
};

type ActivityRow = {
  activity_id: string;
  start_time: string;
  duration_min: number | string;
  distance_km: number | string;
  pace_min_per_km: number | string;
  average_hr: number | string;
  rpe: number | string | null;
};

type RecommendationRow = {
  cluster_label: number;
  selected_intensity: string;
  recommended_frequency_per_week: number;
  created_at: string;
};

type WeeklyPoint = {
  key: string;
  label: string;
  sessions: number;
};

type CalendarDay = {
  key: string;
  date: Date;
  count: number;
};

// =====================================================
// HELPERS
// =====================================================

function number(value: unknown): number {
  if (value === null || value === undefined || value === "") {
    return 0;
  }

  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function durationText(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const mins = total % 60;

  return `${hours}j ${String(mins).padStart(2, "0")}m`;
}

function paceText(pace: number): string {
  if (!Number.isFinite(pace) || pace <= 0) {
    return "-";
  }

  const seconds = Math.round(pace * 60);
  const minutes = Math.floor(seconds / 60);

  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

function startOfDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

function startOfWeek(date: Date): Date {
  const result = startOfDay(date);
  const day = (result.getDay() + 6) % 7;

  result.setDate(result.getDate() - day);
  return result;
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function dateKey(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function shortDate(date: Date): string {
  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
  });
}

function getActivityDate(activity: ActivityRow): Date | null {
  const date = new Date(activity.start_time);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getActivityPace(activity: ActivityRow): number {
  const pace = number(activity.pace_min_per_km);

  if (pace > 0) return pace;

  const distance = number(activity.distance_km);
  const duration = number(activity.duration_min);

  return distance > 0 && duration > 0 ? duration / distance : 0;
}

// =====================================================
// REUSABLE CARD
// =====================================================

function SectionCard({
  title,
  subtitle,
  icon: Icon = Activity,
  children,
}: {
  title: string;
  subtitle?: string;
  icon?: typeof Activity;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-900">{title}</h2>

          {subtitle && (
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              {subtitle}
            </p>
          )}
        </div>

        <div className="shrink-0 rounded-xl bg-emerald-50 p-2.5 text-emerald-600">
          <Icon size={18} />
        </div>
      </div>

      {children}
    </section>
  );
}

function EmptyState({
  message = "Belum ada data aktivitas.",
}: {
  message?: string;
}) {
  return (
    <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 px-5 text-center text-sm text-slate-400">
      {message}
    </div>
  );
}

// =====================================================
// WEEKLY FREQUENCY CHART
// =====================================================


function WeeklyFrequencyChart({ data }: { data: WeeklyPoint[] }) {
  const max = Math.max(1, ...data.map((item) => item.sessions));

  return (
    <div className="w-full min-w-0">
      {/* Chart description */}
      <div className="mb-5 flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500">Total sesi setiap minggu</p>

        <span className="shrink-0 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-medium text-emerald-700">
          8 Minggu
        </span>
      </div>

      {/* Chart */}
      <div className="w-full overflow-x-auto pb-1">
        <div className="grid min-w-[440px] grid-cols-8 gap-2">
          {data.map((item) => {
            const height =
              item.sessions > 0 ? Math.max(5, (item.sessions / max) * 100) : 0;

            const [startLabel, endLabel] = item.label.split("–");

            return (
              <div
                key={item.key}
                className="flex min-w-0 flex-col items-center"
              >
                {/* Session count */}
                <div className="mb-2 flex h-6 items-center justify-center">
                  <span className="text-xs font-semibold tabular-nums text-slate-700">
                    {item.sessions}
                  </span>
                </div>

                {/* Bar */}
                <div className="flex h-36 w-full items-end justify-center rounded-lg bg-slate-50">
                  <div
                    className={`w-full max-w-9 rounded-t-md transition-all duration-300 ${
                      item.sessions > 0 ? "bg-emerald-500" : "bg-transparent"
                    }`}
                    style={{
                      height: `${height}%`,
                    }}
                    title={`${item.label}: ${item.sessions} sesi`}
                  />
                </div>

                {/* Fixed-height date labels */}
                <div className="mt-3 flex h-11 w-full flex-col items-center justify-start gap-0.5 text-center">
                  <span className="whitespace-nowrap text-[10px] font-medium leading-4 text-slate-600">
                    {startLabel}
                  </span>

                  <span className="whitespace-nowrap text-[10px] leading-4 text-slate-400">
                    {endLabel}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer */}
      <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-4">
        <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />

        <p className="text-xs text-slate-500">
          Setiap batang mewakili satu minggu (Senin–Minggu)
        </p>
      </div>
    </div>
  );
}


// =====================================================
// ACTIVITY CALENDAR
// =====================================================


function ActivityCalendar({
  activities,
  now,
}: {
  activities: ActivityRow[];
  now: Date;
}) {
  const [viewDate, setViewDate] = useState(
    () => new Date(now.getFullYear(), now.getMonth(), 1),
  );

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();

  const calendar = useMemo(() => {
    const counts = new Map<string, number>();

    for (const activity of activities) {
      const date = getActivityDate(activity);

      if (!date || date > now) continue;

      const key = dateKey(date);
      counts.set(key, (counts.get(key) || 0) + 1);
    }

    const firstDate = new Date(year, month, 1);
    const lastDate = new Date(year, month + 1, 0);

    // Senin = 0, Minggu = 6
    const offset = (firstDate.getDay() + 6) % 7;

    // Selalu isi kalender sampai akhir minggu
    const totalCells = Math.ceil((offset + lastDate.getDate()) / 7) * 7;

    const days = Array.from({ length: totalCells }, (_, index) => {
      const date = new Date(year, month, index - offset + 1);

      const key = dateKey(date);

      return {
        key,
        date,
        count: counts.get(key) || 0,
        isCurrentMonth:
          date.getMonth() === month && date.getFullYear() === year,
        isToday: key === dateKey(now),
        isFuture: date > now,
      };
    });

    const currentMonthDays = days.filter((day) => day.isCurrentMonth);

    return {
      days,
      activeDays: currentMonthDays.filter((day) => day.count > 0).length,
      totalSessions: currentMonthDays.reduce((sum, day) => sum + day.count, 0),
    };
  }, [activities, now, year, month]);

  const monthLabel = viewDate.toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
  });

  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth();

  function changeMonth(amount: number) {
    setViewDate(new Date(year, month + amount, 1));
  }

  function getDayColor(
    count: number,
    isOutsideMonth: boolean,
    isFuture: boolean,
  ) {
    if (isOutsideMonth) {
      return "bg-slate-200/70 text-slate-400";
    }

    if (isFuture) {
      return "bg-slate-50 text-slate-300";
    }

    if (count === 0) {
      return "bg-slate-100 text-slate-600";
    }

    if (count === 1) {
      return "bg-emerald-100 text-emerald-800";
    }

    if (count === 2) {
      return "bg-emerald-300 text-emerald-950";
    }

    return "bg-emerald-600 text-white";
  }

  return (
    <div className="w-full min-w-0">
      {/* Month navigation */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-bold capitalize text-slate-900">
          {monthLabel}
        </h3>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setViewDate(new Date(now.getFullYear(), now.getMonth(), 1))
            }
            disabled={isCurrentMonth}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Hari Ini
          </button>

          <button
            type="button"
            onClick={() => changeMonth(-1)}
            aria-label="Bulan sebelumnya"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50"
          >
            <span className="text-lg leading-none">‹</span>
          </button>

          <button
            type="button"
            onClick={() => changeMonth(1)}
            disabled={isCurrentMonth}
            aria-label="Bulan berikutnya"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span className="text-lg leading-none">›</span>
          </button>
        </div>
      </div>

      {/* Monthly summary */}
      <div className="mb-5 grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-emerald-50 p-4">
          <p className="text-xs text-slate-500">Hari Aktif</p>

          <p className="mt-2 text-2xl font-bold text-emerald-700">
            {calendar.activeDays}
            <span className="ml-1 text-xs font-normal text-slate-500">
              hari
            </span>
          </p>
        </div>

        <div className="rounded-xl bg-slate-50 p-4">
          <p className="text-xs text-slate-500">Total Sesi</p>

          <p className="mt-2 text-2xl font-bold text-slate-900">
            {calendar.totalSessions}
            <span className="ml-1 text-xs font-normal text-slate-500">
              sesi
            </span>
          </p>
        </div>
      </div>

      {/* Calendar grid */}
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((day) => (
          <div
            key={day}
            className="pb-2 text-center text-[11px] font-semibold text-slate-400"
          >
            {day}
          </div>
        ))}

        {calendar.days.map((day) => (
          <div
            key={day.key}
            title={`${day.date.toLocaleDateString("id-ID", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}: ${day.count} sesi`}
            className={`
              relative flex aspect-square min-w-0
              flex-col items-center justify-center
              rounded-lg text-xs font-semibold
              transition-colors
              ${getDayColor(day.count, !day.isCurrentMonth, day.isFuture)}
              ${day.isToday ? "ring-2 ring-emerald-500 ring-offset-1" : ""}
            `}
          >
            <span>{day.date.getDate()}</span>

            {day.count > 0 && day.isCurrentMonth && (
              <span
                className={`mt-1 h-1 w-1 rounded-full ${
                  day.count >= 3 ? "bg-white" : "bg-emerald-700"
                }`}
              />
            )}
          </div>
        ))}
      </div>

      {/* Legend */}
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
        <span className="text-[11px] text-slate-400">0 sesi</span>

        <div className="h-3 w-3 rounded bg-slate-100" />
        <div className="h-3 w-3 rounded bg-emerald-100" />
        <div className="h-3 w-3 rounded bg-emerald-300" />
        <div className="h-3 w-3 rounded bg-emerald-600" />

        <span className="text-[11px] text-slate-400">3+ sesi</span>
      </div>
    </div>
  );
}


// =====================================================
// PROFILE CARD
// =====================================================

function ProfileCard({
  profile,
  activityCount,
}: {
  profile: Profile | null;
  activityCount: number;
}) {
  const name = profile?.name || "Pengguna RunWise";

  const initials = name
    .split(" ")
    .filter(Boolean)
    .map((word) => word[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const age = profile?.birth_date ? getAge(profile.birth_date) : null;

  return (
    <div className="rounded-2xl bg-slate-900 p-6 text-white shadow-sm">
      <div className="mb-5 flex items-center gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-xl font-bold">
          {initials}
        </div>

        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold">{name}</h2>

          <p className="mt-1 text-xs text-slate-400">Profil Pelari</p>
        </div>
      </div>

      <div className="mb-5 h-px bg-slate-800" />

      <div className="space-y-3 text-sm">
        <div className="flex justify-between gap-3">
          <span className="text-slate-400">Usia</span>
          <span>{age == null ? "-" : `${age} tahun`}</span>
        </div>

        <div className="flex justify-between gap-3">
          <span className="text-slate-400">Tinggi</span>
          <span>
            {number(profile?.height_cm) > 0
              ? `${number(profile?.height_cm).toFixed(0)} cm`
              : "-"}
          </span>
        </div>

        <div className="flex justify-between gap-3">
          <span className="text-slate-400">Berat</span>
          <span>
            {number(profile?.weight_kg) > 0
              ? `${number(profile?.weight_kg).toFixed(1)} kg`
              : "-"}
          </span>
        </div>

        <div className="flex justify-between gap-3">
          <span className="text-slate-400">Total Aktivitas</span>
          <span>{activityCount} sesi</span>
        </div>
      </div>
    </div>
  );
}

// =====================================================
// RECOMMENDATION CARD
// =====================================================

function RecommendationCard({
  recommendation,
}: {
  recommendation: RecommendationRow | null;
}) {
  return (
    <SectionCard
      title="Rekomendasi Terbaru"
      subtitle="Hasil analisis latihan terakhir"
      icon={Target}
    >
      {!recommendation ? (
        <p className="text-sm leading-relaxed text-slate-500">
          Belum ada rekomendasi. Buat rekomendasi melalui halaman Rekomendasi.
        </p>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-slate-500">Cluster</span>

            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              Cluster {recommendation.cluster_label}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-slate-500">Tujuan Latihan</span>

            <span className="text-right text-sm font-semibold text-slate-800">
              {recommendation.selected_intensity}
            </span>
          </div>

          <div className="rounded-xl bg-emerald-50 p-4">
            <p className="text-xs text-emerald-700">Frekuensi Rekomendasi</p>

            <p className="mt-2 text-3xl font-bold text-emerald-800">
              {recommendation.recommended_frequency_per_week}
              <span className="ml-2 text-sm font-normal">sesi/minggu</span>
            </p>
          </div>

          <p className="text-xs text-slate-400">
            {formatDateId(recommendation.created_at)}
          </p>
        </div>
      )}
    </SectionCard>
  );
}

// =====================================================
// DASHBOARD PAGE
// =====================================================

export default function Dashboard() {
  const [profile, setProfile] = useState<Profile | null>(null);

  const [activities, setActivities] = useState<ActivityRow[]>([]);

  const [recommendation, setRecommendation] =
    useState<RecommendationRow | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [now] = useState(() => new Date());

  // ===================================================
  // FETCH DATA
  // ===================================================

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();

        if (!active) return;

        const user = auth.user;

        if (authError || !user) {
          setError(
            authError?.message ||
              "Sesi login tidak ditemukan. Silakan masuk kembali.",
          );

          return;
        }

        const [profileRes, activityRes, recommendationRes] = await Promise.all([
          supabase
            .from("users")
            .select("user_id,name,birth_date,gender,height_cm,weight_kg")
            .eq("user_id", user.id)
            .maybeSingle(),

          supabase
            .from("running_activity")
            .select(
              "activity_id,start_time,duration_min,distance_km,pace_min_per_km,average_hr,rpe",
            )
            .eq("user_id", user.id)
            .order("start_time", {
              ascending: false,
            }),

          supabase
            .from("recommendation")
            .select(
              "cluster_label,selected_intensity,recommended_frequency_per_week,created_at",
            )
            .eq("user_id", user.id)
            .order("created_at", {
              ascending: false,
            })
            .limit(1)
            .maybeSingle(),
        ]);

        if (!active) return;

        const firstError =
          profileRes.error || activityRes.error || recommendationRes.error;

        if (firstError) {
          setError(firstError.message);
        }

        const meta = user.user_metadata || {};

        const dbProfile = profileRes.data as Profile | null;

        const fallbackProfile: Profile = {
          user_id: user.id,
          name: String(
            meta.name ||
              meta.full_name ||
              user.email?.split("@")[0] ||
              "Pengguna RunWise",
          ),
          birth_date: String(meta.birth_date || ""),
          gender: String(meta.gender || ""),
          height_cm: number(meta.height_cm),
          weight_kg: number(meta.weight_kg),
        };

        setProfile(dbProfile || fallbackProfile);

        setActivities((activityRes.data || []) as ActivityRow[]);

        setRecommendation(recommendationRes.data as RecommendationRow | null);
      } catch (err) {
        if (!active) return;

        setError(
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat memuat dashboard.",
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    load();

    return () => {
      active = false;
    };
  }, []);

  // ===================================================
  // OVERALL STATISTICS
  // ===================================================

  const stats = useMemo(() => {
    const totalDistance = activities.reduce(
      (sum, activity) => sum + Math.max(0, number(activity.distance_km)),
      0,
    );

    const totalMinutes = activities.reduce(
      (sum, activity) => sum + Math.max(0, number(activity.duration_min)),
      0,
    );

    const pace = totalDistance > 0 ? totalMinutes / totalDistance : 0;

    return {
      totalDistance,
      totalMinutes,
      pace,
    };
  }, [activities]);

  // ===================================================
  // LAST 7 DAYS
  // ===================================================

  const last7Days = useMemo(() => {
    const from = addDays(startOfDay(now), -6);

    const recent = activities.filter((activity) => {
      const date = getActivityDate(activity);

      return date !== null && date >= from && date <= now;
    });

    const distance = recent.reduce(
      (sum, activity) => sum + Math.max(0, number(activity.distance_km)),
      0,
    );

    const duration = recent.reduce(
      (sum, activity) => sum + Math.max(0, number(activity.duration_min)),
      0,
    );

    return {
      sessions: recent.length,
      distance,
      duration,
    };
  }, [activities, now]);

  // ===================================================
  // MONTHLY DISTANCE
  // ===================================================

  const chartData = useMemo<DistancePoint[]>(() => {
    const buckets: {
      key: string;
      label: string;
      km: number;
    }[] = [];

    for (let i = 5; i >= 0; i--) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);

      buckets.push({
        key: `${date.getFullYear()}-${date.getMonth()}`,
        label: date.toLocaleDateString("id-ID", {
          month: "short",
        }),
        km: 0,
      });
    }

    for (const activity of activities) {
      const date = getActivityDate(activity);

      if (!date || date > now) continue;

      const key = `${date.getFullYear()}-${date.getMonth()}`;

      const bucket = buckets.find((item) => item.key === key);

      if (bucket) {
        bucket.km += Math.max(0, number(activity.distance_km));
      }
    }

    return buckets.map((bucket) => ({
      m: bucket.label,
      km: Number(bucket.km.toFixed(2)),
    }));
  }, [activities, now]);

  // ===================================================
  // WEEKLY FREQUENCY
  // ===================================================

  const weekly = useMemo<WeeklyPoint[]>(() => {
    const currentWeek = startOfWeek(now);

    const buckets = Array.from({ length: 8 }, (_, index) => {
      const date = addDays(currentWeek, (index - 7) * 7);

      const endDate = addDays(date, 6);

      const startLabel = date.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
      });

      const endLabel = endDate.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
      });

      return {
        key: dateKey(date),
        label: `${startLabel}–${endLabel}`,
        sessions: 0,
      };
    });

    for (const activity of activities) {
      const date = getActivityDate(activity);

      if (!date || date > now) continue;

      const key = dateKey(startOfWeek(date));

      const bucket = buckets.find((item) => item.key === key);

      if (bucket) {
        bucket.sessions += 1;
      }
    }

    return buckets;
  }, [activities, now]);

  // ===================================================
  // LOADING
  // ===================================================

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl space-y-5">
        <div className="h-16 animate-pulse rounded-xl bg-slate-100" />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div
              key={index}
              className="h-32 animate-pulse rounded-2xl bg-slate-100"
            />
          ))}
        </div>

        <div className="h-72 animate-pulse rounded-2xl bg-slate-100" />
      </div>
    );
  }

  // ===================================================
  // RENDER
  // ===================================================

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-10">
      <PageHeader
        title="Dashboard"
        description="Pantau aktivitas dan perkembangan latihan lari Anda."
      />

      {error && (
        <div className="rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-600">
          {error}
        </div>
      )}

      {/* =============================================
          STATISTIK UTAMA
      ============================================= */}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Aktivitas"
          value={String(activities.length)}
          icon={Footprints}
          note="Seluruh sesi tercatat"
        />

        <StatCard
          label="Total Jarak"
          value={stats.totalDistance.toFixed(1)}
          unit="km"
          icon={MapPin}
          note="Akumulasi jarak lari"
        />

        <StatCard
          label="Total Durasi"
          value={durationText(stats.totalMinutes)}
          icon={Clock3}
          note="Akumulasi waktu latihan"
        />

        <StatCard
          label="Pace Gabungan"
          value={paceText(stats.pace)}
          unit="/km"
          icon={TrendingUp}
          note="Total durasi ÷ total jarak"
        />
      </div>

      {/* =============================================
          RINGKASAN 7 HARI
      ============================================= */}

      <section className="rounded-2xl border border-emerald-100 bg-emerald-50/70 p-5">
        <div className="mb-4 flex items-center gap-2">
          <CalendarDays size={19} className="text-emerald-700" />

          <div>
            <h2 className="font-semibold text-slate-900">
              Ringkasan 7 Hari Terakhir
            </h2>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {[
            {
              label: "Sesi Latihan",
              value: `${last7Days.sessions} sesi`,
            },
            {
              label: "Total Jarak",
              value: `${last7Days.distance.toFixed(1)} km`,
            },
            {
              label: "Total Durasi",
              value: durationText(last7Days.duration),
            },
          ].map((item) => (
            <div key={item.label} className="rounded-xl bg-white p-4">
              <p className="text-xs text-slate-500">{item.label}</p>

              <p className="mt-2 text-xl font-bold text-slate-900">
                {item.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* =============================================
          GRAFIK JARAK + PROFIL
      ============================================= */}

      <div className="grid gap-5 xl:grid-cols-[1.6fr_0.85fr]">
        <SectionCard
          title="Perkembangan Jarak Lari"
          subtitle="Total kilometer setiap bulan selama 6 bulan terakhir"
          icon={TrendingUp}
        >
          <DistanceChart data={chartData} />

          <p className="mt-3 text-xs text-slate-400">
            Bulan berjalan menampilkan jarak yang sudah tercatat sampai hari
            ini.
          </p>
        </SectionCard>

        <div className="space-y-5">
          <ProfileCard profile={profile} activityCount={activities.length} />

          <RecommendationCard recommendation={recommendation} />
        </div>
      </div>

      {/* =============================================
          GRAFIK MINGGUAN + KALENDER
      ============================================= */}

      <div className="grid gap-5 lg:grid-cols-2">
        <SectionCard
          title="Frekuensi Latihan Mingguan"
          subtitle="Perbandingan jumlah sesi selama 8 minggu terakhir"
          icon={Footprints}
        >
          <WeeklyFrequencyChart data={weekly} />
        </SectionCard>

        <SectionCard
          title="Kalender Aktivitas"
          subtitle="Pantau hari dan frekuensi latihan setiap bulan"
          icon={CalendarDays}
        >
          <ActivityCalendar activities={activities} now={now} />
        </SectionCard>
      </div>

      {/* =============================================
          RIWAYAT AKTIVITAS TERBARU
      ============================================= */}

      <SectionCard
        title="Aktivitas Terbaru"
        subtitle="Lima sesi terakhir yang tersimpan"
        icon={Activity}
      >
        {activities.length === 0 ? (
          <EmptyState message="Belum ada aktivitas. Tambahkan aktivitas melalui halaman Rekomendasi." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs uppercase text-slate-400">
                  <th className="pb-4 pr-4 font-semibold">Tanggal</th>
                  <th className="pb-4 pr-4 font-semibold">Jarak</th>
                  <th className="pb-4 pr-4 font-semibold">Durasi</th>
                  <th className="pb-4 pr-4 font-semibold">Pace</th>
                  <th className="pb-4 pr-4 font-semibold">Avg HR</th>
                  <th className="pb-4 font-semibold">RPE</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {activities.slice(0, 5).map((activity) => {
                  const hr = number(activity.average_hr);
                  const rpe =
                    activity.rpe === null ? null : number(activity.rpe);

                  return (
                    <tr
                      key={activity.activity_id}
                      className="text-slate-600 transition hover:bg-slate-50"
                    >
                      <td className="py-4 pr-4 font-medium text-slate-800">
                        {formatDateId(activity.start_time)}
                      </td>

                      <td className="py-4 pr-4">
                        {number(activity.distance_km).toFixed(2)} km
                      </td>

                      <td className="py-4 pr-4">
                        {number(activity.duration_min).toFixed(0)} menit
                      </td>

                      <td className="py-4 pr-4">
                        {paceText(getActivityPace(activity))} /km
                      </td>

                      <td className="py-4 pr-4">
                        {hr > 0 ? `${hr.toFixed(0)} bpm` : "-"}
                      </td>

                      <td className="py-4">
                        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                          {rpe !== null && rpe >= 1 && rpe <= 10
                            ? `${rpe.toFixed(0)}/10`
                            : "-"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
