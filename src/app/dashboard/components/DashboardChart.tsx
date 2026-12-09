// src/app/dashboard/components/DashboardChart.tsx
'use client';

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { toShortLabel } from "@/lib/dates";
import { formatearMonto } from "@/lib/format";

interface DayData {
  date: string;
  income: number;
  expense: number;
}

interface DashboardChartProps {
  data: DayData[] | undefined;
  rangeLabel: string;
}

// El eje llega como claves de día local ("YYYY-MM-DD"), así que el rótulo sale del
// string: pasarlo por `new Date` mostraba el día anterior en UTC-3.
export function toChartPoints(data: DayData[]) {
  return data.map((d) => ({ ...d, date: toShortLabel(d.date) }));
}

// Panel del kit: blanco, borde hairline y radio 18, igual que las tarjetas del
// resumen. El gráfico no cambia: mismos datos, mismo eje.
const CLASE_PANEL = 'min-w-0 rounded-[18px] border border-hairline bg-surface p-4 md:p-5';

export function DashboardChart({ data, rangeLabel }: DashboardChartProps) {
  const titulo = (
    <h2 className="mb-4 font-display text-xl italic text-ink break-words">
      Ingresos vs Egresos ({rangeLabel})
    </h2>
  );

  if (!data || data.length === 0) {
    return (
      <div className={CLASE_PANEL}>
        {titulo}
        <div className="flex h-64 items-center justify-center text-ink-muted">
          No hay datos disponibles
        </div>
      </div>
    );
  }

  const chartData = toChartPoints(data);

  return (
    <div className={CLASE_PANEL}>
      {titulo}
      <div className="h-64 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 5, right: 5, left: 5, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--hairline)" />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 10 }}
              stroke="var(--ink-soft)" />
            <YAxis
              tick={{ fontSize: 10 }}
              stroke="var(--ink-soft)"
              tickFormatter={(value) => formatearMonto(Number(value))} />
            <Tooltip
              contentStyle={{
                backgroundColor: "var(--surface)",
                border: "1px solid var(--hairline)",
                borderRadius: "12px",
                fontSize: 12,
                color: "var(--ink)",
              }}
              formatter={(value) => [formatearMonto(Number(value)), ""]} />
            <Legend />
            <Bar dataKey="income" name="Ingresos" fill="var(--positive-strong)" radius={[4, 4, 0, 0]} />
            <Bar dataKey="expense" name="Egresos" fill="var(--negative-strong)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
