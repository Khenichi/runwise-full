"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
export default function OnboardingGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function check() {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (!active) return;
        if (error || !data.user) {
          router.replace("/login");
          return;
        }
        const { data: profile, error: pe } = await supabase
          .from("users")
          .select("onboarding_completed")
          .eq("user_id", data.user.id)
          .single();
        if (!active) return;
        if (pe || !profile)
          throw new Error(pe?.message || "Profil belum tersedia.");
        if (!profile.onboarding_completed) {
          router.replace("/onboarding");
          return;
        }
        setReady(true);
      } catch (e) {
        if (active)
          setError(e instanceof Error ? e.message : "Gagal memeriksa profil.");
      }
    }
    void check();
    return () => {
      active = false;
    };
  }, [router]);
  if (error)
    return (
      <main className="p-8 text-center">
        <p role="alert" className="text-red-700">
          {error}
        </p>
        <button
          onClick={() => window.location.reload()}
          className="mt-3 rounded-lg border px-4 py-2"
        >
          Coba lagi
        </button>
      </main>
    );
  if (!ready)
    return (
      <main className="p-8 text-center text-slate-500">
        Memeriksa pengaturan awal...
      </main>
    );
  return <>{children}</>;
}
