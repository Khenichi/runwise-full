"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Footprints } from "lucide-react";
import { supabase } from "@/lib/supabase";

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", birthDate: "", gender: "", height: "", weight: "", email: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((v) => ({ ...v, [key]: value }));
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage("");
    const { data, error } = await supabase.auth.signUp({
      email: form.email,
      password: form.password,
      options: {
        data: {
          name: form.name,
          birth_date: form.birthDate,
          gender: form.gender,
          height_cm: Number(form.height),
          weight_kg: Number(form.weight),
        },
      },
    });
    if (error) {
      setMessage(error.message);
      setLoading(false);
      return;
    }
    if (data.session) {
      router.replace("/dashboard");
      router.refresh();
    } else {
      setMessage("Registrasi berhasil. Cek email untuk verifikasi, lalu masuk melalui halaman login.");
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-7 flex items-center gap-3"><span className="rounded-xl bg-emerald-600 p-2 text-white"><Footprints size={22} /></span><div><p className="font-bold">RunWise</p><p className="text-xs text-slate-400">Training Insight</p></div></div>
        <h1 className="text-2xl font-bold">Buat Akun</h1>
        <p className="mt-2 text-sm text-slate-500">Profil digunakan untuk identitas pengguna dan ringkasan dashboard.</p>
        <form onSubmit={handleRegister} className="mt-7 space-y-4">
          <Field label="Nama"><input required className="input" value={form.name} onChange={(e) => set("name", e.target.value)} /></Field>
          <Field label="Tanggal Lahir"><input required type="date" className="input" value={form.birthDate} onChange={(e) => set("birthDate", e.target.value)} /></Field>
          <Field label="Jenis Kelamin"><select required className="input" value={form.gender} onChange={(e) => set("gender", e.target.value)}><option value="">Pilih</option><option value="Male">Laki-laki</option><option value="Female">Perempuan</option></select></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Tinggi (cm)"><input required type="number" min="100" max="250" className="input" value={form.height} onChange={(e) => set("height", e.target.value)} /></Field>
            <Field label="Berat (kg)"><input required type="number" min="25" max="300" step="0.1" className="input" value={form.weight} onChange={(e) => set("weight", e.target.value)} /></Field>
          </div>
          <Field label="Email"><input required type="email" className="input" value={form.email} onChange={(e) => set("email", e.target.value)} /></Field>
          <Field label="Password"><input required type="password" minLength={6} className="input" value={form.password} onChange={(e) => set("password", e.target.value)} /></Field>
          {message && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{message}</p>}
          <button disabled={loading} className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{loading ? "Mendaftarkan..." : "Daftar"}</button>
        </form>
        <p className="mt-6 text-center text-sm text-slate-500">Sudah punya akun? <Link href="/login" className="font-semibold text-emerald-600">Masuk</Link></p>
      </div>
      <style jsx global>{`.input{width:100%;border:1px solid #e2e8f0;border-radius:.75rem;padding:.75rem 1rem;font-size:.875rem;outline:none;background:white}.input:focus{border-color:#10b981}`}</style>
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-2 block text-sm font-medium text-slate-700">{label}</span>{children}</label>;
}
