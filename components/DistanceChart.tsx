"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type DistancePoint = { m: string; km: number };

export default function DistanceChart({ data }: { data: DistancePoint[] }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ left: -20, right: 8, top: 10 }}>
          <defs>
            <linearGradient id="fillDistance" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="m" axisLine={false} tickLine={false} tick={{ fill: "#94a3b8", fontSize: 12 }} />
          <YAxis axisLine={false} tickLine={false} tick={{ fill: "#94a3b8", fontSize: 12 }} />
          <Tooltip formatter={(value) => [`${Number(value).toFixed(1)} km`, "Jarak"]} />
          <Area type="monotone" dataKey="km" stroke="#10b981" strokeWidth={3} fill="url(#fillDistance)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
