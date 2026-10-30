"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";

export default function EmailConfirmedPage() {
  const router = useRouter();

  const [message, setMessage] = useState("Memproses pendaftaran...");
  const [registered, setRegistered] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function finishVerification() {
      const params = new URLSearchParams(window.location.search);
      const mode = params.get("mode");

      // Pengguna diarahkan ke sini setelah registrasi
      if (mode === "registered") {
        if (active) {
          setRegistered(true);
          setMessage(
            "Pendaftaran berhasil! Jika verifikasi email diwajibkan, silakan periksa email Anda terlebih dahulu. Jika tidak, Anda dapat langsung masuk menggunakan akun yang telah dibuat.",
          );
          setLoading(false);
        }
        return;
      }

      // Pengguna datang dari link verifikasi email
      try {
        const { data, error } = await supabase.auth.getSession();

        if (error) throw error;

        if (!data.session) {
          if (active) {
            setMessage(
              "Sesi verifikasi belum tersedia. Periksa kembali link email.",
            );
            setLoading(false);
          }
          return;
        }

        // Logout otomatis agar pengguna login manual
        const { error: signOutError } = await supabase.auth.signOut({
          scope: "local",
        });

        if (signOutError) throw signOutError;

        if (active) {
          router.replace("/login?verified=1");
        }
      } catch (error) {
        console.error("Email confirmation error:", error);

        if (active) {
          setMessage("Verifikasi gagal. Silakan coba kembali.");
          setLoading(false);
        }
      }
    }

    void finishVerification();

    return () => {
      active = false;
    };
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        {loading ? (
          <Loader2
            size={40}
            className="mx-auto mb-5 animate-spin text-emerald-600"
          />
        ) : registered ? (
          <CheckCircle2 size={48} className="mx-auto mb-5 text-emerald-600" />
        ) : null}

        <h1 className="mb-3 text-xl font-bold text-slate-900">
          {loading
            ? "Memproses..."
            : registered
              ? "Pendaftaran Berhasil!"
              : "Konfirmasi Email"}
        </h1>

        <p className="text-sm leading-7 text-slate-600">{message}</p>

        {!loading && (
          <Link
            href="/login"
            className="mt-7 flex h-12 items-center justify-center rounded-xl bg-emerald-600 text-sm font-semibold text-white transition hover:bg-emerald-700"
          >
            Kembali ke Login
          </Link>
        )}
      </div>
    </main>
  );
}
