"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Footprints,
  Loader2,
  LockKeyhole,
  Mail,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";

import { supabase } from "@/lib/supabase";

function LoginLoading() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50">
      <Loader2 size={28} className="animate-spin text-emerald-600" />
    </main>
  );
}

// =====================================================
// LOGIN CONTENT
// =====================================================

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const verified = searchParams.get("verified") === "1";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [message, setMessage] = useState("");

  // =====================================================
  // CHECK EXISTING SESSION
  // =====================================================

  useEffect(() => {
    let active = true;

    async function checkSession() {
      try {
        const { data, error } = await supabase.auth.getSession();

        if (!active) return;

        if (error) {
          console.error("Session check error:", error);
          return;
        }

        if (data.session) {
          router.replace("/dashboard");
          return;
        }
      } catch (error) {
        console.error("Session check error:", error);
      } finally {
        if (active) {
          setChecking(false);
        }
      }
    }

    void checkSession();

    return () => {
      active = false;
    };
  }, [router]);

  // =====================================================
  // HANDLE LOGIN
  // =====================================================

  async function handleLogin(event: FormEvent) {
    event.preventDefault();

    if (loading) return;

    setLoading(true);
    setMessage("");

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        throw error;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      console.error("RUNWISE LOGIN ERROR:", error);

      const authError = error as {
        message?: string;
        code?: string;
        status?: number;
      };

      if (authError.code === "email_not_confirmed") {
        setMessage(
          "Email belum diverifikasi. Silakan buka email dan klik tautan verifikasi sebelum login.",
        );
      } else if (authError.code === "invalid_credentials") {
        setMessage(
          "Email atau password tidak sesuai. Pastikan akun sudah terdaftar dan gunakan password yang benar.",
        );
      } else if (authError.message) {
        setMessage(`Gagal login: ${authError.message}`);
      } else {
        setMessage("Terjadi kesalahan saat login. Silakan coba kembali.");
      }
    } finally {
      setLoading(false);
    }
  }

  // =====================================================
  // LOADING STATE
  // =====================================================

  if (checking) {
    return <LoginLoading />;
  }

  // =====================================================
  // RENDER
  // =====================================================

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 px-4 py-10 sm:px-6">
      {/* Background decoration */}
      <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-emerald-100/50 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-28 -left-24 h-80 w-80 rounded-full bg-emerald-100/40 blur-3xl" />

      <div className="relative w-full max-w-md">
        {/* Branding */}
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

        {/* Login card */}
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-7">
            <h2 className="text-2xl font-bold text-slate-900">
              Selamat Datang!
            </h2>

            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              Masuk untuk melihat progres dan rekomendasi latihan larimu.
            </p>
          </div>

          {/* Email verification success */}
          {verified && (
            <div
              role="status"
              className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
            >
              Email berhasil diverifikasi. Silakan login menggunakan email dan
              password yang telah didaftarkan.
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-5">
            {/* Email */}
            <div>
              <label
                htmlFor="login-email"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Email
              </label>

              <div className="relative">
                <Mail
                  size={18}
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                />

                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="nama@email.com"
                  className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/10"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <label
                  htmlFor="login-password"
                  className="text-sm font-semibold text-slate-700"
                >
                  Password
                </label>

                <Link
                  href="/forgot-password"
                  className="text-xs font-semibold text-emerald-600 transition hover:text-emerald-700 hover:underline"
                >
                  Lupa password?
                </Link>
              </div>

              <div className="relative">
                <LockKeyhole
                  size={18}
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                />

                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Masukkan password"
                  className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-11 pr-12 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/10"
                />

                <button
                  type="button"
                  aria-label={
                    showPassword ? "Sembunyikan password" : "Lihat password"
                  }
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </div>

            {/* Error */}
            {message && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-3.5 text-sm text-red-700"
              >
                <AlertCircle size={17} className="mt-0.5 shrink-0" />
                <span>{message}</span>
              </div>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={loading}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  Sedang masuk...
                </>
              ) : (
                <>
                  Masuk ke RunWise
                  <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>

          {/* Register link */}
          <div className="mt-7 border-t border-slate-100 pt-6 text-center">
            <p className="text-sm text-slate-500">
              Belum punya akun?{" "}
              <Link
                href="/register"
                className="font-semibold text-emerald-600 hover:text-emerald-700 hover:underline"
              >
                Daftar sekarang
              </Link>
            </p>
          </div>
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

// =====================================================
// PAGE WRAPPER - NEXT.JS 15 SUSPENSE FIX
// =====================================================

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginLoading />}>
      <LoginContent />
    </Suspense>
  );
}
