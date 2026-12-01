"use client";

import Link from "next/link";
import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Footprints,
  HeartPulse,
  Loader2,
  LockKeyhole,
  Mail,
  Ruler,
  ShieldCheck,
  UserRound,
  UsersRound,
  Weight,
  X,
} from "lucide-react";

import { supabase } from "@/lib/supabase";

// =====================================================
// TYPES
// =====================================================

type RegisterForm = {
  name: string;
  birthDate: string;
  gender: string;
  height: string;
  weight: string;
  email: string;
  password: string;
  confirmPassword: string;
};

const initialForm: RegisterForm = {
  name: "",
  birthDate: "",
  gender: "",
  height: "",
  weight: "",
  email: "",
  password: "",
  confirmPassword: "",
};

// =====================================================
// REUSABLE FIELD
// =====================================================

function Field({
  label,
  htmlFor,
  icon: Icon,
  children,
}: {
  label: string;
  htmlFor: string;
  icon: typeof UserRound;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label
        htmlFor={htmlFor}
        className="mb-2 block text-sm font-semibold text-slate-700"
      >
        {label}
      </label>

      <div className="relative">
        <Icon
          size={18}
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
        />

        {children}
      </div>
    </div>
  );
}

const MIN_AGE = 18;
const MAX_AGE = 90;
const AGE_ERROR = `RunWise hanya diperuntukkan bagi pengguna berusia ${MIN_AGE}–${MAX_AGE} tahun.`;

function isEligibleAge(age: number): boolean {
  return Number.isInteger(age) && age >= MIN_AGE && age <= MAX_AGE;
}

const inputClass =
  "h-12 w-full min-w-0 rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/10";

// =====================================================
// REGISTER PAGE
// =====================================================

export default function RegisterPage() {
  const router = useRouter();

  const [form, setForm] = useState<RegisterForm>(initialForm);

  const [showPassword, setShowPassword] = useState(false);

  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  function set<K extends keyof RegisterForm>(key: K, value: RegisterForm[K]) {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  }

  // ===================================================
  // PASSWORD VALIDATION
  // ===================================================

  const passwordRules = [
    {
      label: "Minimal 8 karakter",
      valid: form.password.length >= 8,
    },
    {
      label: "Mengandung huruf",
      valid: /[A-Za-z]/.test(form.password),
    },
    {
      label: "Mengandung angka",
      valid: /[0-9]/.test(form.password),
    },
  ];

  const passwordValid = passwordRules.every((rule) => rule.valid);

  const passwordsMatch =
    form.confirmPassword.length > 0 && form.password === form.confirmPassword;

  // ===================================================
  // AGE CALCULATION
  // ===================================================

  function calculateAge(birthDate: string) {
    const date = new Date(`${birthDate}T00:00:00`);

    if (Number.isNaN(date.getTime())) return -1;

    const today = new Date();

    let age = today.getFullYear() - date.getFullYear();

    const monthDifference = today.getMonth() - date.getMonth();

    if (
      monthDifference < 0 ||
      (monthDifference === 0 && today.getDate() < date.getDate())
    ) {
      age--;
    }

    return age;
  }

  const userAge = calculateAge(form.birthDate);
  const ageValid = isEligibleAge(userAge);
  const showAgeError = Boolean(form.birthDate) && !ageValid;

  // ===================================================
  // HANDLE REGISTER
  // ===================================================

  async function handleRegister(event: FormEvent) {
    event.preventDefault();

    if (loading) return;

    setError("");
    setSuccess("");

    const name = form.name.trim();
    const email = form.email.trim().toLowerCase();

    const age = calculateAge(form.birthDate);
    const height = Number(form.height);
    const weight = Number(form.weight);

    if (!name) {
      setError("Nama lengkap wajib diisi.");
      return;
    }

    if (!isEligibleAge(age)) {
      setError(AGE_ERROR);
      return;
    }

    if (!["Male", "Female"].includes(form.gender)) {
      setError("Pilih jenis kelamin.");
      return;
    }

    if (!Number.isFinite(height) || height < 100 || height > 250) {
      setError("Tinggi badan harus antara 100–250 cm.");
      return;
    }

    if (!Number.isFinite(weight) || weight < 25 || weight > 300) {
      setError("Berat badan harus antara 25–300 kg.");
      return;
    }

    if (!passwordValid) {
      setError(
        "Password harus minimal 8 karakter serta mengandung huruf dan angka.",
      );
      return;
    }

    if (!passwordsMatch) {
      setError("Konfirmasi password tidak sesuai.");
      return;
    }

    setLoading(true);

    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password: form.password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/confirmed`,
          data: {
            name,
            birth_date: form.birthDate,
            gender: form.gender,
            height_cm: height,
            weight_kg: weight,
          },
        },
      });

      if (signUpError) {
        throw signUpError;
      }

      // Hapus session otomatis jika Confirm Email dinonaktifkan
      if (data.session) {
        const { error: signOutError } = await supabase.auth.signOut();

        if (signOutError) {
          throw signOutError;
        }
      }

      // Arahkan ke halaman konfirmasi setelah registrasi
      router.replace("/auth/confirmed?mode=registered");
      router.refresh();
      return;
    } catch (err) {
      console.error("Register error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Registrasi gagal. Silakan coba kembali.",
      );
    } finally {
      setLoading(false);
    }
  }

  // ===================================================
  // RENDER
  // ===================================================

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 px-4 py-10 sm:px-6">
      {/* Background decorations */}
      <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-emerald-100/50 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-28 -left-24 h-80 w-80 rounded-full bg-emerald-100/40 blur-3xl" />

      <div className="relative w-full max-w-lg">
        {/* Brand */}
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/15">
            <Footprints size={27} />
          </div>

          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
            RunWise
          </h1>

          <p className="mt-1 text-xs font-medium tracking-wide text-slate-500">
            YOUR SMART RUNNING COMPANION
          </p>
        </div>

        {/* Register Card */}
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          {success ? (
            // =========================================
            // SUCCESS STATE
            // =========================================
            <div className="py-5 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 size={32} />
              </div>

              <h2 className="mt-5 text-2xl font-bold text-slate-900">
                Pendaftaran Berhasil!
              </h2>

              <p className="mt-3 text-sm leading-7 text-slate-500">{success}</p>

              <div className="mt-5 rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                <p className="text-xs font-medium text-emerald-800">
                  Email verifikasi dikirim ke:
                </p>

                <p className="mt-1 break-all text-sm font-bold text-emerald-900">
                  {form.email.trim()}
                </p>
              </div>

              <p className="mt-4 text-xs text-slate-500">
                Jika belum menerima email, periksa folder Spam atau Junk.
              </p>

              <Link
                href="/login"
                className="mt-7 flex h-12 items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-bold text-white transition hover:bg-emerald-700"
              >
                Kembali ke Login
                <ArrowRight size={17} />
              </Link>
            </div>
          ) : (
            <>
              {/* Heading */}
              <div className="mb-7">
                <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                  <Activity size={14} />
                  Mulai Perjalanan Larimu
                </div>

                <h2 className="text-2xl font-bold text-slate-900">Buat Akun</h2>

                <p className="mt-2 text-sm leading-relaxed text-slate-500">
                  Lengkapi profil untuk mendapatkan pengalaman latihan yang
                  lebih personal.
                </p>
              </div>

              <form onSubmit={handleRegister} className="space-y-5">
                {/* Section: Personal */}
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <UserRound size={16} className="text-emerald-600" />

                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                    Informasi Pribadi
                  </h3>
                </div>

                {/* Name */}
                <Field
                  label="Nama Lengkap"
                  htmlFor="register-name"
                  icon={UserRound}
                >
                  <input
                    id="register-name"
                    required
                    autoComplete="name"
                    value={form.name}
                    onChange={(event) => set("name", event.target.value)}
                    placeholder="Masukkan nama lengkap"
                    className={inputClass}
                  />
                </Field>

                {/* Date + Gender */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="min-w-0">
                    <Field
                      label="Tanggal Lahir"
                      htmlFor="register-birthdate"
                      icon={CalendarDays}
                    >
                      <input
                        id="register-birthdate"
                        required
                        type="date"
                        max={new Date().toISOString().split("T")[0]}
                        value={form.birthDate}
                        onChange={(event) =>
                          set("birthDate", event.target.value)
                        }
                        aria-invalid={showAgeError}
                        aria-describedby={
                          showAgeError ? "register-age-error" : undefined
                        }
                        className={
                          showAgeError
                            ? inputClass.replace(
                                "border-slate-200",
                                "border-red-500",
                              )
                            : inputClass
                        }
                      />
                    </Field>
                    {showAgeError && (
                      <p
                        id="register-age-error"
                        role="alert"
                        className="mt-1.5 text-xs text-red-500"
                      >
                        {AGE_ERROR}
                      </p>
                    )}
                  </div>

                  <Field
                    label="Jenis Kelamin"
                    htmlFor="register-gender"
                    icon={UsersRound}
                  >
                    <select
                      id="register-gender"
                      required
                      value={form.gender}
                      onChange={(event) => set("gender", event.target.value)}
                      className={inputClass}
                    >
                      <option value="">Pilih jenis kelamin</option>

                      <option value="Male">Laki-laki</option>

                      <option value="Female">Perempuan</option>
                    </select>
                  </Field>
                </div>

                {/* Height + Weight */}
                <div className="grid grid-cols-2 gap-4">
                  <Field
                    label="Tinggi (cm)"
                    htmlFor="register-height"
                    icon={Ruler}
                  >
                    <input
                      id="register-height"
                      required
                      type="number"
                      min={100}
                      max={250}
                      step="0.1"
                      value={form.height}
                      onChange={(event) => set("height", event.target.value)}
                      placeholder="170"
                      className={inputClass}
                    />
                  </Field>

                  <Field
                    label="Berat (kg)"
                    htmlFor="register-weight"
                    icon={Weight}
                  >
                    <input
                      id="register-weight"
                      required
                      type="number"
                      min={25}
                      max={300}
                      step="0.1"
                      value={form.weight}
                      onChange={(event) => set("weight", event.target.value)}
                      placeholder="65"
                      className={inputClass}
                    />
                  </Field>
                </div>

                {/* Section: Account */}
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3 pt-2">
                  <LockKeyhole size={16} className="text-emerald-600" />

                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                    Informasi Akun
                  </h3>
                </div>

                {/* Email */}
                <Field label="Email" htmlFor="register-email" icon={Mail}>
                  <input
                    id="register-email"
                    required
                    type="email"
                    autoComplete="email"
                    value={form.email}
                    onChange={(event) => set("email", event.target.value)}
                    placeholder="nama@email.com"
                    className={inputClass}
                  />
                </Field>

                {/* Password */}
                <Field
                  label="Password"
                  htmlFor="register-password"
                  icon={LockKeyhole}
                >
                  <input
                    id="register-password"
                    required
                    type={showPassword ? "text" : "password"}
                    minLength={8}
                    autoComplete="new-password"
                    value={form.password}
                    onChange={(event) => set("password", event.target.value)}
                    placeholder="Buat password"
                    className={`${inputClass} pr-12`}
                  />

                  <button
                    type="button"
                    aria-label={
                      showPassword ? "Sembunyikan password" : "Lihat password"
                    }
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((previous) => !previous)}
                    className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                  </button>
                </Field>

                {/* Password Requirements */}
                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="mb-3 text-xs font-semibold text-slate-700">
                    Persyaratan Password
                  </p>

                  <div className="space-y-2">
                    {passwordRules.map((rule) => (
                      <div key={rule.label} className="flex items-center gap-2">
                        {rule.valid ? (
                          <Check size={15} className="text-emerald-600" />
                        ) : (
                          <X size={15} className="text-slate-300" />
                        )}

                        <span
                          className={`text-xs ${
                            rule.valid ? "text-emerald-700" : "text-slate-500"
                          }`}
                        >
                          {rule.label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Confirm Password */}
                <Field
                  label="Konfirmasi Password"
                  htmlFor="register-confirm-password"
                  icon={LockKeyhole}
                >
                  <input
                    id="register-confirm-password"
                    required
                    type={showConfirmPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={form.confirmPassword}
                    onChange={(event) =>
                      set("confirmPassword", event.target.value)
                    }
                    placeholder="Ulangi password"
                    className={`${inputClass} pr-12`}
                  />

                  <button
                    type="button"
                    aria-label={
                      showConfirmPassword
                        ? "Sembunyikan konfirmasi password"
                        : "Lihat konfirmasi password"
                    }
                    aria-pressed={showConfirmPassword}
                    onClick={() =>
                      setShowConfirmPassword((previous) => !previous)
                    }
                    className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    {showConfirmPassword ? (
                      <EyeOff size={19} />
                    ) : (
                      <Eye size={19} />
                    )}
                  </button>
                </Field>

                {form.confirmPassword && (
                  <p
                    className={`-mt-2 flex items-center gap-1.5 text-xs ${
                      passwordsMatch ? "text-emerald-600" : "text-red-500"
                    }`}
                  >
                    {passwordsMatch ? <Check size={14} /> : <X size={14} />}

                    {passwordsMatch
                      ? "Password sudah cocok"
                      : "Konfirmasi password belum cocok"}
                  </p>
                )}

                {/* Error */}
                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-3.5 text-sm text-red-700"
                  >
                    <AlertCircle size={17} className="mt-0.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                {/* Submit */}
                <button
                  type="submit"
                  disabled={
                    loading || !passwordValid || !passwordsMatch || !ageValid
                  }
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      Mendaftarkan...
                    </>
                  ) : (
                    <>
                      Daftar Sekarang
                      <ArrowRight size={18} />
                    </>
                  )}
                </button>
              </form>

              {/* Login Link */}
              <div className="mt-7 border-t border-slate-100 pt-6 text-center">
                <p className="text-sm text-slate-500">
                  Sudah punya akun?{" "}
                  <Link
                    href="/login"
                    className="font-semibold text-emerald-600 hover:text-emerald-700 hover:underline"
                  >
                    Masuk
                  </Link>
                </p>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-400">
          <ShieldCheck size={15} />
          Akun dilindungi oleh Supabase Authentication
        </div>
      </div>
    </main>
  );
}
