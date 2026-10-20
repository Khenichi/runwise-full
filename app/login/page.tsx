"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Footprints } from "lucide-react";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) router.replace("/dashboard");
    });
  }, [router]);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage("");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setMessage(error.message);
      setLoading(false);
      return;
    }
    router.replace("/dashboard");
    router.refresh();
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-7 flex items-center gap-3">
          <span className="rounded-xl bg-emerald-600 p-2 text-white"><Footprints size={22} /></span>
          <div><p className="font-bold">RunWise</p><p className="text-xs text-slate-400">Training Insight</p></div>
        </div>
        <h1 className="text-2xl font-bold">Selamat Datang</h1>
        <p className="mt-2 text-sm text-slate-500">Masuk untuk melihat aktivitas dan rekomendasi latihanmu.</p>
        <form onSubmit={handleLogin} className="mt-7 space-y-4">
          <Field label="Email"><input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input" placeholder="nama@email.com" /></Field>
          <Field label="Password"><input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="input" placeholder="••••••••" /></Field>
          {message && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-600">{message}</p>}
          <button disabled={loading} className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{loading ? "Masuk..." : "Masuk"}</button>
        </form>
        <p className="mt-6 text-center text-sm text-slate-500">Belum punya akun? <Link href="/register" className="font-semibold text-emerald-600">Daftar</Link></p>
      </div>
      <style jsx global>{`.input{width:100%;border:1px solid #e2e8f0;border-radius:.75rem;padding:.75rem 1rem;font-size:.875rem;outline:none}.input:focus{border-color:#10b981}`}</style>
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-2 block text-sm font-medium text-slate-700">{label}</span>{children}</label>;
}
