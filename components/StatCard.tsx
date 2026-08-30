import type { LucideIcon } from "lucide-react";

export default function StatCard({ label, value, unit, icon: Icon, note }: {
  label: string;
  value: string;
  unit?: string;
  icon: LucideIcon;
  note: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-5 flex items-center justify-between">
        <span className="text-sm text-slate-500">{label}</span>
        <span className="rounded-xl bg-emerald-50 p-2 text-emerald-600"><Icon size={18} /></span>
      </div>
      <div>
        <span className="text-2xl font-bold text-slate-900">{value}</span>
        {unit && <span className="ml-1 text-sm text-slate-400">{unit}</span>}
      </div>
      <p className="mt-2 text-xs text-slate-400">{note}</p>
    </div>
  );
}
