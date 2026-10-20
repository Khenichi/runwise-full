"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Footprints, History, LayoutDashboard, LogOut, Sparkles } from "lucide-react";
import { supabase } from "@/lib/supabase";

const menus = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/recommendation", label: "Rekomendasi", icon: Sparkles },
  { href: "/tracking", label: "Tracking Lari", icon: History },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-30 flex h-16 items-center border-b border-slate-200 bg-white px-5 lg:hidden">
        <Footprints className="mr-2 text-emerald-600" />
        <span className="font-bold">RunWise</span>
      </header>
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white p-5 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div className="mb-9 flex items-center gap-3 px-2">
          <div className="rounded-xl bg-emerald-600 p-2 text-white"><Footprints size={22} /></div>
          <div><div className="font-bold text-slate-900">RunWise</div><div className="text-xs text-slate-400">Training Insight</div></div>
        </div>
        <nav className="space-y-2">
          {menus.map((m) => {
            const active = pathname === m.href;
            const Icon = m.icon;
            return (
              <Link key={m.href} href={m.href} className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition ${active ? "bg-emerald-50 text-emerald-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"}`}>
                <Icon size={18} />{m.label}
              </Link>
            );
          })}
        </nav>
        <button onClick={logout} className="mt-auto flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-900">
          <LogOut size={18} /> Keluar
        </button>
      </aside>
      <nav className="fixed inset-x-3 bottom-3 z-40 flex justify-around rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-lg backdrop-blur lg:hidden">
        {menus.map((m) => {
          const Icon = m.icon;
          const active = pathname === m.href;
          return <Link key={m.href} href={m.href} className={`flex min-w-20 flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] ${active ? "bg-emerald-50 text-emerald-700" : "text-slate-400"}`}><Icon size={18} />{m.label}</Link>;
        })}
      </nav>
    </>
  );
}
