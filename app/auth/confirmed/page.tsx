"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function EmailConfirmedPage() {
  const router = useRouter();
  const [message, setMessage] = useState("Memverifikasi email...");

  useEffect(() => {
    let active = true;

    async function finishVerification() {
      try {
        // Supabase client memproses token dari URL.
        const { data, error } = await supabase.auth.getSession();

        if (error) throw error;

        if (!data.session) {
          setMessage(
            "Sesi verifikasi belum tersedia. Periksa kembali link email.",
          );
          return;
        }

        // Akhiri sesi otomatis setelah verifikasi.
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
        }
      }
    }

    void finishVerification();

    return () => {
      active = false;
    };
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50">
      <p className="text-sm text-slate-600">{message}</p>
    </main>
  );
}
