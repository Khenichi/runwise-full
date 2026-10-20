"use client";

import { useEffect, useMemo, useState } from "react";
import PageHeader from "@/components/PageHeader";
import StatCard from "@/components/StatCard";
import DistanceChart, { type DistancePoint } from "@/components/DistanceChart";
import { supabase } from "@/lib/supabase";
import { formatDateId, getAge } from "@/lib/date";
import { Activity, Clock3, Footprints, HeartPulse, MapPin, TrendingUp } from "lucide-react";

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

export default function Dashboard() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [activities, setActivities] = useState<ActivityRow[]>([]);
  const [recommendation, setRecommendation] = useState<RecommendationRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      setLoading(true);
      const { data: auth, error: authError } = await supabase.auth.getUser();
      const user = auth.user;
      if (authError || !user) {
        setError(authError?.message || "Sesi login tidak ditemukan. Silakan masuk kembali.");
        setLoading(false);
        return;
      }

      const [profileRes, activityRes, recommendationRes] = await Promise.all([
        supabase.from("users").select("user_id,name,birth_date,gender,height_cm,weight_kg").eq("user_id", user.id).maybeSingle(),
        supabase.from("running_activity").select("activity_id,start_time,duration_min,distance_km,pace_min_per_km,average_hr,rpe").eq("user_id", user.id).order("start_time", { ascending: false }),
        supabase.from("recommendation").select("cluster_label,selected_intensity,recommended_frequency_per_week,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      ]);

      const firstError = profileRes.error || activityRes.error || recommendationRes.error;
      if (firstError) setError(firstError.message);
      // Login memakai auth.users; profil lengkap disimpan di public.users.
      // Fallback metadata hanya untuk tampilan bila baris profil belum tersinkron.
      const meta = user.user_metadata || {};
      const dbProfile = profileRes.data as Profile | null;
      const fallbackProfile: Profile = {
        user_id: user.id,
        name: String(meta.name || meta.full_name || user.email?.split("@")[0] || "Pengguna RunWise"),
        birth_date: String(meta.birth_date || ""),
        gender: String(meta.gender || ""),
        height_cm: Number(meta.height_cm || 0),
        weight_kg: Number(meta.weight_kg || 0),
      };
      setProfile(dbProfile || fallbackProfile);
      if (!dbProfile && !firstError) {
        setError("Profil belum ditemukan di public.users. Jalankan SQL sinkronisasi profil yang disertakan agar data tersimpan permanen.");
      }
      setActivities((activityRes.data || []) as ActivityRow[]);
      setRecommendation(recommendationRes.data as RecommendationRow | null);
      setLoading(false);
    }
    load();
  }, []);

  const stats = useMemo(() => {
    const totalDistance = activities.reduce((s, a) => s + Number(a.distance_km || 0), 0);
    const totalMinutes = activities.reduce((s, a) => s + Number(a.duration_min || 0), 0);
    const hrs = activities.map((a) => Number(a.average_hr)).filter((v) => v > 0);
    const avgHr = hrs.length ? hrs.reduce((a, b) => a + b, 0) / hrs.length : 0;
    return { totalDistance, totalMinutes, avgHr };
  }, [activities]);

  const chartData = useMemo<DistancePoint[]>(() => {
    const now = new Date();
    const buckets: { key: string; label: string; km: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      buckets.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleDateString("id-ID", { month: "short" }), km: 0 });
    }
    for (const a of activities) {
      const d = new Date(a.start_time);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      const bucket = buckets.find((b) => b.key === key);
      if (bucket) bucket.km += Number(a.distance_km || 0);
    }
    return buckets.map((b) => ({ m: b.label, km: Number(b.km.toFixed(2)) }));
  }, [activities]);

  function durationText(min: number) {
    const h = Math.floor(min / 60);
    const m = Math.round(min % 60);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }


  if (loading) return <div className="mx-auto max-w-7xl text-sm text-slate-500">Memuat dashboard...</div>;

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Dashboard" description="Ringkasan profil dan track record latihan berdasarkan aktivitas lari yang sudah tersimpan." />
      {error && <div className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-600">{error}</div>}
      <div className="grid gap-5 xl:grid-cols-[1.65fr_.8fr]">
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Total Aktivitas" value={String(activities.length)} icon={Footprints} note="Seluruh aktivitas tersimpan" />
            <StatCard label="Total Jarak" value={stats.totalDistance.toFixed(1)} unit="km" icon={MapPin} note="Akumulasi jarak lari" />
            <StatCard label="Durasi Latihan" value={durationText(stats.totalMinutes)} unit="jam" icon={Clock3} note="Total durasi lari" />
            <StatCard label="Rata-rata HR" value={stats.avgHr ? stats.avgHr.toFixed(0) : "-"} unit={stats.avgHr ? "bpm" : undefined} icon={HeartPulse} note="Selama aktivitas lari" />
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between"><div><h2 className="font-semibold text-slate-900">Perkembangan Jarak Lari</h2><p className="mt-1 text-xs text-slate-400">Akumulasi jarak per bulan</p></div><TrendingUp className="text-emerald-600" size={20} /></div>
            <DistanceChart data={chartData} />
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold">Aktivitas Terbaru</h2>
            {activities.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">Belum ada aktivitas. Masukkan aktivitas melalui halaman Rekomendasi.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-sm">
                  <thead className="text-xs uppercase text-slate-400"><tr><th className="pb-3">Tanggal</th><th className="pb-3">Jarak</th><th className="pb-3">Durasi</th><th className="pb-3">Avg HR</th><th className="pb-3">RPE</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {activities.slice(0, 5).map((a) => (
                      <tr key={a.activity_id} className="text-slate-600">
                        <td className="py-4">{formatDateId(a.start_time)}</td>
                        <td className="py-4">{Number(a.distance_km).toFixed(1)} km</td>
                        <td className="py-4">{Number(a.duration_min).toFixed(0)} menit</td>
                        <td className="py-4">{Number(a.average_hr).toFixed(0)} bpm</td>
                        <td className="py-4"><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">{a.rpe == null ? '-' : `${Number(a.rpe).toFixed(0)}/10`}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-5">
          <div className="rounded-2xl bg-slate-900 p-6 text-white">
            <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500 text-xl font-bold">{(profile?.name || "U").split(" ").map((x) => x[0]).join("").slice(0, 2).toUpperCase()}</div>
            <h2 className="text-xl font-bold">{profile?.name || "Pengguna RunWise"}</h2>
            <div className="my-5 h-px bg-slate-800" />
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between"><dt className="text-slate-400">Usia</dt><dd>{getAge(profile?.birth_date) ?? "-"} {profile?.birth_date ? "tahun" : ""}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Tinggi</dt><dd>{profile ? `${Number(profile.height_cm).toFixed(0)} cm` : "-"}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Target</dt><dd>{recommendation ? `${recommendation.recommended_frequency_per_week} sesi/minggu` : "Belum ada"}</dd></div>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}
