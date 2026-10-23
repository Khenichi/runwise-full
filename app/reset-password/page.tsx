"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Footprints,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  X,
} from "lucide-react";

import { supabase } from "@/lib/supabase";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [checking, setChecking] = useState(true);
  const [validSession, setValidSession] = useState(false);

  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");

  const minLength = password.length >= 8;
  const hasLetter = /[A-Za-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const matches = confirmPassword.length > 0 && password === confirmPassword;

  const validPassword = minLength && hasLetter && hasNumber;

  // ===================================================
  // CHECK PASSWORD RECOVERY SESSION
  // ===================================================

  useEffect(() => {
    let active = true;

    const params = new URLSearchParams(window.location.search);

    const hashParams = new URLSearchParams(
      window.location.hash.replace(/^#/, ""),
    );

    const urlError =
      params.get("error_description") || hashParams.get("error_description");

    if (urlError) {
      setError(
        "Link reset password tidak valid atau sudah kedaluwarsa. Silakan minta link baru.",
      );
      setChecking(false);
      return;
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (event === "PASSWORD_RECOVERY" && session) {
        setValidSession(true);
        setError("");
        setChecking(false);
      }
    });

    async function checkSession() {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();

        if (!active) return;

        if (sessionError) {
          throw sessionError;
        }

        if (data.session) {
          setValidSession(true);
          setError("");
        } else {
          setValidSession(false);
          setError(
            "Sesi reset password tidak ditemukan atau sudah kedaluwarsa. Silakan minta link baru.",
          );
        }
      } catch (err) {
        console.error(err);

        if (active) {
          setError("Gagal memverifikasi link reset password.");
        }
      } finally {
        if (active) setChecking(false);
      }
    }

    void checkSession();

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // ===================================================
  // UPDATE PASSWORD
  // ===================================================

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    if (loading || !validSession) return;

    setError("");

    if (!validPassword) {
      setError(
        "Password harus minimal 8 karakter serta mengandung huruf dan angka.",
      );
      return;
    }

    if (password !== confirmPassword) {
      setError("Konfirmasi password tidak sesuai.");
      return;
    }

    setLoading(true);

    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        throw updateError;
      }

      setSuccess(true);
      setPassword("");
      setConfirmPassword("");

      // Return to login after successful reset.
      const { error: signOutError } = await supabase.auth.signOut();

      if (signOutError) {
        console.warn("Password updated but sign-out failed:", signOutError);
      }
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error ? err.message : "Gagal memperbarui password.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 px-4 py-10 sm:px-6">
      <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-emerald-100/50 blur-3xl" />

      <div className="relative w-full max-w-md">
        {/* Branding */}
        <div className="mb-7 flex flex-col items-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white">
            <Footprints size={27} />
          </div>

          <h1 className="mt-4 text-2xl font-bold text-slate-900">RunWise</h1>

          <p className="mt-1 text-xs font-medium tracking-wide text-slate-500">
            YOUR SMART RUNNING COMPANION
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          {/* Loading */}
          {checking ? (
            <div className="py-10 text-center">
              <Loader2
                size={30}
                className="mx-auto animate-spin text-emerald-600"
              />

              <p className="mt-4 text-sm text-slate-500">
                Memverifikasi link reset password...
              </p>
            </div>
          ) : success ? (
            /* Success */
            <div className="py-3 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 size={32} />
              </div>

              <h2 className="mt-5 text-2xl font-bold text-slate-900">
                Password Berhasil Diubah!
              </h2>

              <p className="mt-3 text-sm leading-7 text-slate-500">
                Password akun RunWise kamu sudah diperbarui. Silakan masuk
                menggunakan password baru.
              </p>

              <Link
                href="/login"
                className="mt-7 flex h-12 items-center justify-center rounded-xl bg-emerald-600 text-sm font-bold text-white transition hover:bg-emerald-700"
              >
                Kembali ke Login
              </Link>
            </div>
          ) : !validSession ? (
            /* Invalid link */
            <div className="py-3 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-red-50 text-red-500">
                <AlertCircle size={30} />
              </div>

              <h2 className="mt-5 text-xl font-bold text-slate-900">
                Link Tidak Valid
              </h2>

              <p className="mt-3 text-sm leading-7 text-slate-500">
                {error || "Link reset password sudah tidak berlaku."}
              </p>

              <Link
                href="/forgot-password"
                className="mt-7 flex h-12 items-center justify-center rounded-xl bg-emerald-600 text-sm font-bold text-white transition hover:bg-emerald-700"
              >
                Minta Link Baru
              </Link>
            </div>
          ) : (
            /* Password form */
            <>
              <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <LockKeyhole size={23} />
              </div>

              <h2 className="text-2xl font-bold text-slate-900">
                Buat Password Baru
              </h2>

              <p className="mt-2 text-sm leading-relaxed text-slate-500">
                Masukkan password baru untuk mengamankan akun RunWise kamu.
              </p>

              <form onSubmit={handleSubmit} className="mt-7 space-y-5">
                {/* New password */}
                <div>
                  <label
                    htmlFor="new-password"
                    className="mb-2 block text-sm font-semibold text-slate-700"
                  >
                    Password Baru
                  </label>

                  <div className="relative">
                    <LockKeyhole
                      size={18}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                    />

                    <input
                      id="new-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Masukkan password baru"
                      className="h-12 w-full rounded-xl border border-slate-200 pl-11 pr-12 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/10"
                    />

                    <button
                      type="button"
                      aria-label={
                        showPassword ? "Sembunyikan password" : "Lihat password"
                      }
                      onClick={() => setShowPassword((value) => !value)}
                      className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
                    >
                      {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                    </button>
                  </div>
                </div>

                {/* Requirements */}
                <div className="space-y-2 rounded-xl bg-slate-50 p-4">
                  <p className="mb-3 text-xs font-semibold text-slate-700">
                    Persyaratan Password
                  </p>

                  {[
                    {
                      label: "Minimal 8 karakter",
                      valid: minLength,
                    },
                    {
                      label: "Mengandung huruf",
                      valid: hasLetter,
                    },
                    {
                      label: "Mengandung angka",
                      valid: hasNumber,
                    },
                  ].map((rule) => (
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

                {/* Confirm password */}
                <div>
                  <label
                    htmlFor="confirm-password"
                    className="mb-2 block text-sm font-semibold text-slate-700"
                  >
                    Konfirmasi Password
                  </label>

                  <div className="relative">
                    <LockKeyhole
                      size={18}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                    />

                    <input
                      id="confirm-password"
                      type={showConfirm ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(event) =>
                        setConfirmPassword(event.target.value)
                      }
                      placeholder="Ulangi password baru"
                      className="h-12 w-full rounded-xl border border-slate-200 pl-11 pr-12 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/10"
                    />

                    <button
                      type="button"
                      aria-label={
                        showConfirm
                          ? "Sembunyikan konfirmasi password"
                          : "Lihat konfirmasi password"
                      }
                      onClick={() => setShowConfirm((value) => !value)}
                      className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
                    >
                      {showConfirm ? <EyeOff size={19} /> : <Eye size={19} />}
                    </button>
                  </div>

                  {confirmPassword && (
                    <p
                      className={`mt-2 flex items-center gap-1.5 text-xs ${
                        matches ? "text-emerald-600" : "text-red-500"
                      }`}
                    >
                      {matches ? <Check size={14} /> : <X size={14} />}

                      {matches
                        ? "Password sudah cocok"
                        : "Password belum cocok"}
                    </p>
                  )}
                </div>

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl bg-red-50 p-3.5 text-sm text-red-700"
                  >
                    <AlertCircle size={17} className="mt-0.5 shrink-0" />
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || !validPassword || !matches}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 size={17} className="animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={18} />
                      Simpan Password Baru
                    </>
                  )}
                </button>
              </form>
            </>
          )}
        </div>

        <div className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-400">
          <ShieldCheck size={15} />
          Secure password recovery
        </div>
      </div>
    </main>
  );
}
