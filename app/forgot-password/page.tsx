"use client";

import Link from "next/link";
import { useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Footprints,
  Loader2,
  Mail,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";

import { supabase } from "@/lib/supabase";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();

    if (loading) return;

    setLoading(true);
    setError("");

    try {
      const redirectTo = `${window.location.origin}/reset-password`;

      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo,
        },
      );

      if (resetError) {
        throw resetError;
      }

      setSent(true);
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : "Gagal mengirim permintaan reset password.",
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
          {sent ? (
            <div className="text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 size={32} />
              </div>

              <h2 className="mt-5 text-2xl font-bold text-slate-900">
                Periksa Email Kamu
              </h2>

              <p className="mt-3 text-sm leading-7 text-slate-500">
                Jika email tersebut terdaftar, instruksi untuk mengatur ulang
                password akan dikirim ke:
              </p>

              <div className="mt-4 break-all rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
                {email.trim()}
              </div>

              <p className="mt-5 text-xs leading-relaxed text-slate-500">
                Periksa juga folder Spam atau Junk jika email belum ditemukan.
              </p>

              <button
                type="button"
                onClick={() => {
                  setSent(false);
                  setError("");
                }}
                className="mt-6 flex h-11 w-full items-center justify-center rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Kirim Ulang / Ubah Email
              </button>

              <Link
                href="/login"
                className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-emerald-600 hover:underline"
              >
                <ArrowLeft size={16} />
                Kembali ke Login
              </Link>
            </div>
          ) : (
            <>
              <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <Mail size={23} />
              </div>

              <h2 className="text-2xl font-bold text-slate-900">
                Lupa Password?
              </h2>

              <p className="mt-2 text-sm leading-relaxed text-slate-500">
                Masukkan email yang terhubung dengan akun RunWise. Kami akan
                mengirimkan tautan untuk membuat password baru.
              </p>

              <form onSubmit={handleSubmit} className="mt-7 space-y-5">
                <div>
                  <label
                    htmlFor="reset-email"
                    className="mb-2 block text-sm font-semibold text-slate-700"
                  >
                    Alamat Email
                  </label>

                  <div className="relative">
                    <Mail
                      size={18}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                    />

                    <input
                      id="reset-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="nama@email.com"
                      className="h-12 w-full rounded-xl border border-slate-200 pl-11 pr-4 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/10"
                    />
                  </div>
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
                  disabled={loading}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <Loader2 size={17} className="animate-spin" />
                      Mengirim...
                    </>
                  ) : (
                    <>
                      Kirim Link Reset
                      <ArrowRight size={17} />
                    </>
                  )}
                </button>
              </form>

              <Link
                href="/login"
                className="mt-6 flex items-center justify-center gap-2 text-sm font-semibold text-slate-600 hover:text-emerald-600"
              >
                <ArrowLeft size={16} />
                Kembali ke Login
              </Link>
            </>
          )}
        </div>

        <div className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-400">
          <ShieldCheck size={15} />
          Reset password melalui email terverifikasi
        </div>
      </div>
    </main>
  );
}
