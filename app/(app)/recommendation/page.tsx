"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  Activity,
  BrainCircuit,
  CalendarDays,
  CheckCircle2,
  Clock3,
  HeartPulse,
  Loader2,
  MapPin,
  Plus,
  Sparkles,
  Trash2,
  ArrowRight,
} from "lucide-react";

import PageHeader from "@/components/PageHeader";
import { supabase } from "@/lib/supabase";
import {
  buildModelFeatures,
  calculatePace,
  type ActivityForFeatures,
} from "@/lib/features";
import {
  getFrequencyRecommendation,
  getModelSummary,
  predictCluster,
  type Intensity,
} from "@/lib/model";

type ActivityForm = {
  id: string;
  startTime: string;
  distance: string;
  duration: string;
  averageHr: string;
  peakHr: string;
  rpe: string;
};

type RecommendationResult = {
  recommendationId: string;
  clusterLabel: number;
  frequency: number;
  runsLast7d: number;
  features: {
    runs_last_7d: number;
    distance_last_7d: number;
    duration_last_7d: number;
    avg_hr_last_7d: number;
    avg_pace_last_7d: number;
    average_hr: number;
    rest_hours: number;
  };
};

const modelSummary = getModelSummary();

function createActivity(): ActivityForm {
  return {
    // id: crypto.randomUUID(), << INI DI KOMEN KARENA TADI GABISA KE RUN DI LOCALHOST, KARENA CRYPTO RANDOMUUID BELUM ADA DI NEXTJS 13.4.7, JADI DIGANTI DENGAN MATH RANDOM
    id: Math.random().toString(36).substring(2, 10),
    startTime: "",
    distance: "",
    duration: "",
    averageHr: "",
    peakHr: "",
    rpe: "",
  };
}

function formatPace(duration: string, distance: string) {
  const d = Number(duration);
  const km = Number(distance);
  if (!d || !km || km <= 0) return null;
  const pace = d / km;
  const totalSeconds = Math.round(pace * 60);
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

export default function RecommendationPage() {
  const router = useRouter();
  const [activities, setActivities] = useState<ActivityForm[]>([
    createActivity(),
  ]);
  const [intensity, setIntensity] = useState<Intensity>("sedang");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<RecommendationResult | null>(null);

  function updateActivity(
    id: string,
    field: keyof ActivityForm,
    value: string,
  ) {
    setActivities((current) =>
      current.map((item) =>
        item.id === id ? { ...item, [field]: value } : item,
      ),
    );
  }

  function addActivity() {
    setActivities((current) => [...current, createActivity()]);
  }

  function removeActivity(id: string) {
    if (activities.length <= 1) return;
    setActivities((current) => current.filter((item) => item.id !== id));
  }

  function validateActivities() {
    const prepared = activities.map((activity, index) => {
      if (!activity.startTime)
        throw new Error(`Tanggal aktivitas ${index + 1} belum diisi.`);

      const start = new Date(activity.startTime);
      const distance = Number(activity.distance);
      const duration = Number(activity.duration);
      const averageHr = Number(activity.averageHr);
      const peakHr = Number(activity.peakHr);
      const rpe = Number(activity.rpe);

      if (Number.isNaN(start.getTime()))
        throw new Error(`Tanggal aktivitas ${index + 1} tidak valid.`);
      if (!Number.isFinite(distance) || distance <= 0)
        throw new Error(`Jarak aktivitas ${index + 1} harus > 0.`);
      if (!Number.isInteger(duration) || duration <= 0)
        throw new Error(
          `Durasi aktivitas ${index + 1} harus berupa menit bulat > 0.`,
        );
      if (!Number.isFinite(averageHr) || averageHr < 40 || averageHr > 250)
        throw new Error(`Average HR aktivitas ${index + 1} harus 40–250 bpm.`);
      if (!Number.isFinite(peakHr) || peakHr < 40 || peakHr > 250)
        throw new Error(`Peak HR aktivitas ${index + 1} harus 40–250 bpm.`);
      if (peakHr < averageHr)
        throw new Error(
          `Peak HR aktivitas ${index + 1} tidak boleh lebih kecil dari Average HR.`,
        );
      if (!Number.isInteger(rpe) || rpe < 1 || rpe > 10)
        throw new Error(`RPE aktivitas ${index + 1} harus 1–10.`);

      return {
        startTime: start.toISOString(),
        distance,
        duration,
        averageHr,
        peakHr,
        rpe,
        pace: Number(calculatePace(duration, distance).toFixed(2)),
      };
    });

    prepared.sort(
      (a, b) =>
        new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
    );

    const newest = prepared[prepared.length - 1];
    const sevenDaysAgo = new Date(newest.startTime).getTime() - 7 * 86400000;
    if (prepared.some((a) => new Date(a.startTime).getTime() < sevenDaysAgo)) {
      throw new Error(
        "Semua aktivitas input harus berada dalam rentang 7 hari dari aktivitas terbaru.",
      );
    }
    return prepared;
  }

  async function handleRecommendation(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setMessage("");
    setResult(null);

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();
      if (authError || !authData.user)
        throw new Error("Session login tidak ditemukan.");

      const userId = authData.user.id;
      const prepared = validateActivities();
      const inputTimes = prepared.map((a) => a.startTime);
      if (new Set(inputTimes).size !== inputTimes.length) {
        throw new Error(
          "Ada dua aktivitas dengan tanggal dan waktu yang sama.",
        );
      }

      const activityRows = prepared.map((a) => ({
        user_id: userId,
        start_time: a.startTime,
        duration_min: a.duration,
        distance_km: Number(a.distance.toFixed(2)),
        pace_min_per_km: a.pace,
        average_hr: Number(a.averageHr.toFixed(2)),
        peak_hr: Number(a.peakHr.toFixed(2)),
        rpe: a.rpe,
      }));

      const { data: insertedActivities, error: insertActivityError } =
        await supabase
          .from("running_activity")
          .insert(activityRows)
          .select(
            "activity_id,start_time,duration_min,distance_km,pace_min_per_km,average_hr",
          );

      if (insertActivityError) throw insertActivityError;
      if (!insertedActivities?.length)
        throw new Error("Aktivitas gagal disimpan.");

      const sortedInserted = [...insertedActivities].sort(
        (a, b) =>
          new Date(a.start_time).getTime() - new Date(b.start_time).getTime(),
      );
      const currentActivity = sortedInserted[sortedInserted.length - 1];
      const currentStart = new Date(currentActivity.start_time);
      const historyStart = new Date(currentStart.getTime() - 7 * 86400000);

      const { data: historyData, error: historyError } = await supabase
        .from("running_activity")
        .select(
          "activity_id,start_time,duration_min,distance_km,pace_min_per_km,average_hr",
        )
        .eq("user_id", userId)
        .gte("start_time", historyStart.toISOString())
        .lt("start_time", currentStart.toISOString())
        .order("start_time", { ascending: true });
      if (historyError) throw historyError;

      const { data: previousData, error: previousError } = await supabase
        .from("running_activity")
        .select(
          "activity_id,start_time,duration_min,distance_km,pace_min_per_km,average_hr",
        )
        .eq("user_id", userId)
        .lt("start_time", currentStart.toISOString())
        .order("start_time", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (previousError) throw previousError;

      const mapActivity = (a: any): ActivityForFeatures => ({
        activity_id: a.activity_id,
        start_time: a.start_time,
        duration_min: Number(a.duration_min),
        distance_km: Number(a.distance_km),
        pace_min_per_km: Number(a.pace_min_per_km),
        average_hr: Number(a.average_hr),
      });

      const history = (historyData || []).map(mapActivity);
      const previous = previousData ? mapActivity(previousData) : null;

      const { features, runsLast7d } = buildModelFeatures(
        history,
        {
          startTime: currentActivity.start_time,
          durationMin: Number(currentActivity.duration_min),
          distanceKm: Number(currentActivity.distance_km),
          averageHr: Number(currentActivity.average_hr),
        },
        previous,
      );

      const prediction = predictCluster(features);
      const frequency = getFrequencyRecommendation(
        prediction.clusterLabel,
        intensity,
      );

      const { data: recommendationData, error: recommendationError } =
        await supabase
          .from("recommendation")
          .insert({
            user_id: userId,
            cluster_label: prediction.clusterLabel,
            selected_intensity: intensity,
            recommended_frequency_per_week: frequency,
          })
          .select("recommendation_id")
          .single();
      if (recommendationError) throw recommendationError;

      const activityIds = Array.from(
        new Set([
          ...history
            .map((a) => a.activity_id)
            .filter((id): id is string => Boolean(id)),
          currentActivity.activity_id,
        ]),
      );

      if (activityIds.length) {
        const { error: relationError } = await supabase
          .from("recommendation_activity")
          .insert(
            activityIds.map((activityId) => ({
              recommendation_id: recommendationData.recommendation_id,
              activity_id: activityId,
            })),
          );
        if (relationError) throw relationError;
      }

      setResult({
        recommendationId: recommendationData.recommendation_id,
        clusterLabel: prediction.clusterLabel,
        frequency,
        runsLast7d,
        features,
      });
      setMessage(
        "Rekomendasi berhasil dibuat. Jadwal latihan mingguan sudah disiapkan.",
      );
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Rekomendasi Latihan"
        description="Masukkan riwayat lari 7 hari terakhir untuk mendapatkan target frekuensi latihan."
      />

      {!result ? (
        <form onSubmit={handleRecommendation}>
          <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
            <div className="space-y-5">
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 px-6 py-5">
                  <h2 className="font-semibold text-slate-900">
                    Riwayat Lari 7 Hari
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Tambahkan aktivitas yang digunakan sebagai dasar
                    rekomendasi.
                  </p>
                </div>

                <div className="space-y-4 p-6">
                  {activities.map((activity, index) => {
                    const pace = formatPace(
                      activity.duration,
                      activity.distance,
                    );
                    return (
                      <div
                        key={activity.id}
                        className="rounded-2xl border border-slate-200 p-5"
                      >
                        <div className="mb-5 flex items-center justify-between">
                          <div>
                            <p className="text-sm font-semibold">
                              Aktivitas {index + 1}
                            </p>
                            {pace && (
                              <p className="text-xs text-slate-400">
                                Pace otomatis {pace} min/km
                              </p>
                            )}
                          </div>
                          {activities.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeActivity(activity.id)}
                              className="text-slate-400 hover:text-red-500"
                            >
                              <Trash2 size={18} />
                            </button>
                          )}
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                          <InputField
                            icon={<CalendarDays size={16} />}
                            label="Tanggal & Waktu"
                          >
                            <input
                              required
                              type="datetime-local"
                              className="runwise-input"
                              value={activity.startTime}
                              onChange={(e) =>
                                updateActivity(
                                  activity.id,
                                  "startTime",
                                  e.target.value,
                                )
                              }
                            />
                          </InputField>
                          <InputField
                            icon={<MapPin size={16} />}
                            label="Jarak (km)"
                          >
                            <input
                              required
                              type="number"
                              min="0.1"
                              step="0.01"
                              className="runwise-input"
                              value={activity.distance}
                              onChange={(e) =>
                                updateActivity(
                                  activity.id,
                                  "distance",
                                  e.target.value,
                                )
                              }
                            />
                          </InputField>
                          <InputField
                            icon={<Clock3 size={16} />}
                            label="Durasi (menit)"
                          >
                            <input
                              required
                              type="number"
                              min="1"
                              step="1"
                              className="runwise-input"
                              value={activity.duration}
                              onChange={(e) =>
                                updateActivity(
                                  activity.id,
                                  "duration",
                                  e.target.value,
                                )
                              }
                            />
                          </InputField>
                          <InputField
                            icon={<HeartPulse size={16} />}
                            label="Average HR"
                          >
                            <input
                              required
                              type="number"
                              min="40"
                              max="250"
                              className="runwise-input"
                              value={activity.averageHr}
                              onChange={(e) =>
                                updateActivity(
                                  activity.id,
                                  "averageHr",
                                  e.target.value,
                                )
                              }
                            />
                          </InputField>
                          <InputField
                            icon={<HeartPulse size={16} />}
                            label="Peak / Max HR"
                          >
                            <input
                              required
                              type="number"
                              min="40"
                              max="250"
                              className="runwise-input"
                              value={activity.peakHr}
                              onChange={(e) =>
                                updateActivity(
                                  activity.id,
                                  "peakHr",
                                  e.target.value,
                                )
                              }
                            />
                          </InputField>
                          <InputField
                            icon={<Activity size={16} />}
                            label="RPE (1–10)"
                          >
                            <input
                              required
                              type="number"
                              min="1"
                              max="10"
                              step="1"
                              className="runwise-input"
                              value={activity.rpe}
                              onChange={(e) =>
                                updateActivity(
                                  activity.id,
                                  "rpe",
                                  e.target.value,
                                )
                              }
                            />
                          </InputField>
                        </div>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    onClick={addActivity}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 py-3.5 text-sm font-medium text-slate-500 hover:bg-slate-50"
                  >
                    <Plus size={16} /> Tambah Aktivitas
                  </button>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="font-semibold">Intensitas Latihan</h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  {(["rendah", "sedang", "tinggi"] as Intensity[]).map(
                    (item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setIntensity(item)}
                        className={`rounded-xl border p-4 text-left capitalize ${intensity === item ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-slate-200"}`}
                      >
                        {item}
                      </button>
                    ),
                  )}
                </div>
              </section>

              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 size={17} className="animate-spin" /> Memproses...
                  </>
                ) : (
                  <>
                    <Sparkles size={17} /> Buat Rekomendasi
                  </>
                )}
              </button>
            </div>

            <aside className="space-y-5">
              <section className="rounded-2xl bg-slate-900 p-6 text-white">
                <BrainCircuit size={22} className="text-emerald-400" />
                <h3 className="mt-5 font-semibold">Dihitung Otomatis</h3>
                <p className="mt-2 text-sm leading-6 text-slate-400">
                  Data aktivitas diolah menjadi karakteristik pola latihan
                  sebelum masuk ke model clustering.
                </p>
              </section>
              <section className="rounded-2xl border border-slate-200 bg-white p-6">
                <p className="text-sm text-slate-400">Model aktif</p>
                <p className="mt-1 font-semibold">
                  K-Means · {modelSummary.k} cluster ·{" "}
                  {modelSummary.features.length} features
                </p>
              </section>
            </aside>
          </div>
        </form>
      ) : (
        <RecommendationSuccess
          result={result}
          intensity={intensity}
          message={message}
          onTracking={() => router.push("/tracking")}
          onAgain={() => {
            setResult(null);
            setMessage("");
          }}
        />
      )}

      <style jsx global>{`
        .runwise-input {
          width: 100%;
          border: 1px solid #e2e8f0;
          border-radius: 0.75rem;
          background: #fff;
          padding: 0.75rem 0.875rem;
          font-size: 0.875rem;
          color: #0f172a;
          outline: none;
        }
        .runwise-input:focus {
          border-color: #10b981;
          box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.08);
        }
      `}</style>
    </div>
  );
}

function RecommendationSuccess({
  result,
  intensity,
  message,
  onTracking,
  onAgain,
}: {
  result: RecommendationResult;
  intensity: Intensity;
  message: string;
  onTracking: () => void;
  onAgain: () => void;
}) {
  return (
    <div className="mx-auto max-w-3xl">
      <section className="overflow-hidden rounded-3xl border border-emerald-100 bg-white shadow-sm">
        <div className="bg-emerald-600 px-7 py-8 text-white sm:px-10">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15">
            <CheckCircle2 size={26} />
          </div>
          <p className="mt-6 text-sm text-emerald-100">
            Rekomendasi berhasil dibuat
          </p>
          <div className="mt-1 flex items-end gap-3">
            <span className="text-6xl font-bold">{result.frequency}×</span>
            <span className="pb-2 text-lg text-emerald-100">lari / minggu</span>
          </div>
          <p className="mt-4 max-w-xl text-sm leading-6 text-emerald-50">
            Target ini mulai digunakan pada minggu berikutnya. RunWise akan
            membagi sesi ke hari yang berjeda agar latihan lebih merata.
          </p>
        </div>

        <div className="p-7 sm:p-10">
          {message && (
            <p className="mb-6 text-sm text-emerald-700">{message}</p>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <ResultMini
              label="Cluster"
              value={`Cluster ${result.clusterLabel}`}
            />
            <ResultMini label="Intensitas" value={intensity} />
            <ResultMini
              label="Riwayat 7 hari"
              value={`${result.runsLast7d} sesi`}
            />
          </div>

          <div className="mt-7 rounded-2xl bg-slate-50 p-5">
            <div className="flex gap-3">
              <CalendarDays
                className="mt-0.5 shrink-0 text-emerald-600"
                size={20}
              />
              <div>
                <p className="font-semibold text-slate-800">
                  Jadwal harian ada di Tracking
                </p>
                <p className="mt-1 text-sm leading-6 text-slate-500">
                  Contohnya, target 2×/minggu akan dibagi menjadi dua hari
                  berjeda, bukan hanya ditampilkan sebagai angka target.
                </p>
              </div>
            </div>
          </div>

          <button
            onClick={onTracking}
            className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3.5 font-semibold text-white hover:bg-emerald-700"
          >
            Lihat Jadwal & Mulai Tracking <ArrowRight size={18} />
          </button>
          <button
            onClick={onAgain}
            className="mt-3 w-full rounded-xl px-5 py-3 text-sm font-medium text-slate-500 hover:bg-slate-50"
          >
            Kembali ke form rekomendasi
          </button>
        </div>
      </section>
    </div>
  );
}

function ResultMini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-100 p-4">
      <p className="text-xs text-slate-400">{label}</p>
      <p className="mt-1 font-semibold capitalize text-slate-800">{value}</p>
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
