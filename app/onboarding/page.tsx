"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Footprints, Gauge, Trash2, Plus, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ageOnDate } from "@/lib/hr-preprocessing";
import type { ActivityRow } from "@/lib/runwise-engine";
type FormRow = {
  id: string;
  startTime: string;
  distance: string;
  duration: string;
  averageHr: string;
  peakHr: string;
  calories: string;
  rpe: number;
};
const newRow = (): FormRow => ({
  id: `${Date.now()}-${Math.random()}`,
  startTime: "",
  distance: "",
  duration: "",
  averageHr: "",
  peakHr: "",
  calories: "",
  rpe: 5,
});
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
    !row.peakHr &&
    !row.calories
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
// =====================================================
// ACTIVITY FORM
// =====================================================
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
        <FormInput
          label="Kalori terbakar (kcal) — opsional"
          value={row.calories}
          onChange={(value) => onFieldChange("calories", value)}
          placeholder="Contoh: 250"
          min={0}
          max={2147483647}
          step="1"
        />
        <p className="text-xs text-slate-500">
          Isi berdasarkan catatan smartwatch jika tersedia.
        </p>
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
function prepareWithBirthDate(
  birthDate: string,
  rows: FormRow[],
): (ActivityRow & { calories: number | null })[] {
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
      const calories = row.calories.trim() === "" ? null : Number(row.calories);
      if (
        calories !== null &&
        (!Number.isInteger(calories) || calories < 0 || calories > 2147483647)
      ) {
        throw new Error(
          "Kalori harus berupa bilangan bulat non-negatif yang valid.",
        );
      }
      if (Number.isNaN(start.getTime()) || start.getTime() > Date.now()) {
        throw new Error(`Tanggal sesi ${index + 1} tidak valid.`);
      }
      if (
        !Number.isFinite(distance) ||
        distance <= 0 ||
        !Number.isInteger(duration) ||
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
        calories,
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

export default function OnboardingPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<{
    user_id: string;
    birth_date: string;
    name: string;
  } | null>(null);
  const [choice, setChoice] = useState<"yes" | "no" | null>(null);
  const [rows, setRows] = useState<FormRow[]>([newRow()]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data: auth, error: ae } = await supabase.auth.getUser();
        if (ae || !auth.user) {
          router.replace("/login");
          return;
        }
        const { data, error } = await supabase
          .from("users")
          .select("user_id,birth_date,name,onboarding_completed")
          .eq("user_id", auth.user.id)
          .single();
        if (error || !data)
          throw new Error(error?.message || "Profil tidak ditemukan.");
        if (!active) return;
        if (data.onboarding_completed) {
          router.replace("/dashboard");
          return;
        }
        setProfile(data);
      } catch (e) {
        if (active)
          setError(e instanceof Error ? e.message : "Gagal memuat profil.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [router]);
  async function finish() {
    if (busy.current || !profile || !choice) return;
    busy.current = true;
    setSaving(true);
    setError("");
    try {
      const { data: auth, error: ae } = await supabase.auth.getUser();
      if (ae || auth.user?.id !== profile.user_id)
        throw new Error("Silakan login kembali.");
      if (choice === "yes") {
        if (rows.some(isRowEmpty))
          throw new Error("Lengkapi atau hapus sesi kosong.");
        const prepared = prepareWithBirthDate(profile.birth_date, rows);
        if (!prepared.length)
          throw new Error(
            "Tambahkan minimal satu sesi atau pilih belum memiliki histori.",
          );
        const { data: existing, error: readError } = await supabase
          .from("running_activity")
          .select(
            "start_time,distance_km,duration_min,average_hr,peak_hr,rpe,calories",
          )
          .eq("user_id", profile.user_id)
          .in(
            "start_time",
            prepared.map((x) => x.start_time),
          );
        if (readError) throw new Error(readError.message);
        const pending = prepared.filter((row) => {
          const found = existing?.find(
            (x) => Date.parse(x.start_time) === Date.parse(row.start_time),
          );
          if (!found) return true;
          if (
            Number(found.distance_km) !== row.distance_km ||
            Number(found.duration_min) !== row.duration_min ||
            Number(found.average_hr) !== row.average_hr ||
            Number(found.peak_hr) !== row.peak_hr ||
            Number(found.rpe) !== row.rpe ||
            (found.calories == null ? null : Number(found.calories)) !==
              row.calories
          )
            throw new Error(
              "Sesi pada waktu yang sama sudah tersimpan dengan data berbeda. Hapus sesi tersebut dari form.",
            );
          return false;
        });
        if (pending.length) {
          const { error } = await supabase
            .from("running_activity")
            .insert(
              pending.map((row) => ({
                ...row,
                user_id: profile.user_id,
                pace_min_per_km: Number(row.pace_min_per_km.toFixed(4)),
              })),
            );
          if (error) throw new Error(error.message);
        }
      }
      const { data: updated, error } = await supabase
        .from("users")
        .update({ onboarding_completed: true })
        .eq("user_id", profile.user_id)
        .select("user_id")
        .single();
      if (error || !updated)
        throw new Error(error?.message || "Status onboarding gagal disimpan.");
      router.replace("/dashboard");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan onboarding.");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex items-center gap-3 text-emerald-700">
          <Footprints size={30} />
          <span className="text-xl font-bold">RunWise</span>
        </div>
        <section className="rounded-2xl bg-slate-900 p-6 text-white">
          <p className="text-xs font-bold text-emerald-300">PENGATURAN AWAL</p>
          <h1 className="mt-3 text-2xl font-bold">
            Selamat datang{profile?.name ? `, ${profile.name}` : ""}!
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            Catat histori latihan satu kali. Berikutnya, gunakan Tracking untuk
            menambah aktivitas.
          </p>
        </section>
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </p>
        )}
        {loading ? (
          <Loader2 className="animate-spin text-emerald-600" />
        ) : !profile ? (
          <button
            onClick={() => window.location.reload()}
            className="rounded-xl border p-3"
          >
            Coba lagi
          </button>
        ) : (
          <fieldset disabled={saving} className="space-y-5">
            <section className="rounded-2xl border bg-white p-5 space-y-3">
              <h2 className="font-bold">
                Apakah kamu memiliki histori latihan lari?
              </h2>
              <p className="text-sm text-slate-500">
                Jika tersedia, masukkan sesi terakhir dan sesi selama tujuh hari
                sebelum sesi tersebut.
              </p>
              {(
                [
                  ["yes", "Ya, saya memiliki histori latihan"],
                  ["no", "Tidak / belum memiliki data latihan"],
                ] as const
              ).map(([value, label]) => (
                <label
                  key={value}
                  className="flex cursor-pointer gap-3 rounded-xl border p-4"
                >
                  <input
                    type="radio"
                    name="history"
                    checked={choice === value}
                    onChange={() => setChoice(value)}
                  />
                  {label}
                </label>
              ))}
            </section>
            {choice === "yes" && (
              <>
                <p className="text-sm text-slate-600">
                  Kalori bersifat opsional. Isi berdasarkan data perangkat jika
                  tersedia.
                </p>
                {rows.map((row, index) => (
                  <ActivityFormCard
                    key={row.id}
                    row={row}
                    index={index}
                    onRemove={() =>
                      setRows((prev) => prev.filter((x) => x.id !== row.id))
                    }
                    onFieldChange={(key, value) =>
                      setRows((prev) =>
                        prev.map((x) =>
                          x.id === row.id ? { ...x, [key]: value } : x,
                        ),
                      )
                    }
                    onRpeChange={(value) =>
                      setRows((prev) =>
                        prev.map((x) =>
                          x.id === row.id ? { ...x, rpe: value } : x,
                        ),
                      )
                    }
                  />
                ))}
                <button
                  type="button"
                  onClick={() => setRows((prev) => [...prev, newRow()])}
                  className="flex w-full justify-center gap-2 rounded-xl border border-dashed border-emerald-400 p-3 text-emerald-700"
                >
                  <Plus size={18} />
                  Tambah sesi lari
                </button>
              </>
            )}
            {choice === "no" && (
              <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
                Kamu tetap dapat membuat rekomendasi awal tanpa prediksi cluster
                apabila histori belum mencukupi.
              </p>
            )}
            <button
              type="button"
              disabled={!choice || saving}
              onClick={() => void finish()}
              className="w-full rounded-xl bg-emerald-600 p-4 font-bold text-white disabled:opacity-50"
            >
              {saving
                ? "Menyimpan..."
                : choice === "no"
                  ? "Lanjut tanpa histori"
                  : "Simpan histori & lanjut"}
            </button>
          </fieldset>
        )}
      </div>
    </main>
  );
}
