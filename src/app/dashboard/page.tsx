// src/app/dashboard/page.tsx
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getResumenPanel, getPerformanceData } from "../actions/dashboard";
import { getProducts } from "../actions/product";
import { Product } from "@prisma/client";
import { DashboardChart } from "./components/DashboardChart";
import { ProductAnalytics } from "./components/ProductAnalytics";
import { ResumenPanel, type ResumenPanelData } from "./components/ResumenPanel";
import { DashboardLoading } from "./components/DashboardLoading";
import { BranchSelector } from "@/components/ui/BranchSelector";
import { AppShell, CLASE_MENU } from "@/components/ui/AppShell";
import { formatearNumero } from "@/lib/format";
import { toFullLabel } from "@/lib/dates";

type PeriodType = "cierre" | "7" | "30" | "90" | "custom";

const PERIOD_OPTIONS: { value: PeriodType; label: string }[] = [
  { value: "cierre", label: "Desde el último cierre" },
  { value: "7", label: "7 días" },
  { value: "30", label: "30 días" },
  { value: "90", label: "90 días" },
  { value: "custom", label: "Personalizado" },
];

/** Botón del grupo segmentado del kit (`dashboard.html`): pastilla blanca sobre
 *  la pista arena cuando está elegido, texto suave cuando no. */
const clasePeriodo = (activo: boolean) =>
  `min-h-11 whitespace-nowrap rounded-[10px] px-3 text-[13px] font-semibold transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
    activo ? "bg-surface text-ink ring-1 ring-hairline" : "text-ink-muted hover:text-ink"
  }`;

/**
 * Home interna con la disposición del v2 (`polkalinas-sistema-v2/dashboard.html`)
 * sobre la cáscara cacao: encabezado con el saludo, el período como fila de
 * filtros del panel, y las tarjetas del kit.
 *
 * Qué se calcula no cambia: `getResumenPanel` trae los cuatro KPIs, el canal, las
 * últimas ventas, las reservas y los envíos; `getPerformanceData` el gráfico y
 * `getAnalytics` el análisis por producto. Del archivo del v2 no entran los
 * bloques que esta base no puede sostener («Ventas de la semana» con datos
 * diarios falsos, «Por sucursal» sin ese corte en el resumen) ni la campana de
 * notificaciones, que no existe.
 */
export default function DashboardPage() {
  const [branchId, setBranchId] = useState<number | null>(null);
  const [period, setPeriod] = useState<PeriodType>("cierre");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [resumen, setResumen] = useState<ResumenPanelData | null>(null);
  const [performanceData, setPerformanceData] = useState<
    { date: string; income: number; expense: number }[]
  >([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const branchParam = branchId ?? undefined;

      // El rango personalizado necesita las dos fechas: sin ellas no se pide nada.
      if (period === "custom" && (!startDate || !endDate)) {
        await Promise.resolve();
        setResumen(null);
        setLoading(false);
        return;
      }

      // El mismo período gobierna el resumen, el gráfico y el análisis.
      const param = {
        type: period,
        branchId: branchParam,
        ...(period === "custom" ? { startDate, endDate } : {}),
      };

      const [resumenResult, performanceResult, productsResult] = await Promise.all([
        getResumenPanel(param),
        getPerformanceData(param),
        getProducts(branchParam),
      ]);
      if (cancelled) return;
      setResumen(resumenResult.success ? resumenResult.data : null);
      setPerformanceData(performanceResult.success ? performanceResult.data || [] : []);
      setProducts(
        productsResult.success && productsResult.data ? (productsResult.data as Product[]) : []
      );
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [branchId, period, startDate, endDate]);

  const rangeLabel =
    period === "cierre"
      ? "Desde el último cierre de caja"
      : period === "custom"
        ? startDate && endDate
          ? `Del ${toFullLabel(startDate)} al ${toFullLabel(endDate)}`
          : "Sin rango elegido"
        : `Últimos ${period} días`;

  // Resumen honesto de la barra cacao (R6): recuentos que la consulta devolvió.
  const resumenCascara = resumen
    ? `${formatearNumero(resumen.ventas.cantidad)} ventas · ${formatearNumero(
        resumen.paraEnviar.cantidad
      )} para enviar`
    : "Sin datos del período";

  // Las props de la cáscara son las mismas en carga y en cargado (R4): lo único
  // que cambia es el resumen, para no mostrar cifras mientras se pide.
  const shellProps = {
    title: "Dashboard",
    summary: loading ? "Cargando…" : resumenCascara,
    activeHref: "/dashboard",
  };

  // En el celular la acción primaria no tiene encabezado de escritorio: entra
  // al menú ☰, que es donde vive la navegación en esa vista.
  const nuevaVenta = (
    <Link key="nueva-venta" href="/ventas" className={CLASE_MENU}>
      Nueva venta
    </Link>
  );

  if (loading) {
    return (
      <AppShell {...shellProps} menuItems={nuevaVenta}>
        <DashboardLoading />
      </AppShell>
    );
  }

  return (
    <AppShell {...shellProps} menuItems={nuevaVenta}>
      {/* Encabezado del kit: el saludo y el período real. En el celular el
          título y el resumen los lleva la barra cacao de la cáscara. */}
      <div className="hidden flex-wrap items-end justify-between gap-4 md:flex">
        <div className="min-w-0">
          <h1 className="font-display text-[34px] italic leading-tight text-ink">Hola ♡</h1>
          <p className="mt-1 text-sm text-ink-muted">{rangeLabel}</p>
        </div>
        <Link href="/ventas" className="btn btn-primary whitespace-nowrap">
          Nueva venta
        </Link>
      </div>

      {/* Panel del kit: el período y la sucursal abren la página adentro de su
          fila de filtros, nunca sueltos entre el encabezado y las tarjetas (R1). */}
      <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div
            role="group"
            aria-label="Período"
            className="flex flex-wrap gap-1 rounded-xl bg-surface-track p-1"
          >
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPeriod(opt.value)}
                aria-pressed={period === opt.value}
                className={clasePeriodo(period === opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <BranchSelector block onChange={(id) => setBranchId(id)} label="Filtrar por sucursal" />
        </div>

        {period === "custom" && (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-ink-muted">Desde</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="min-h-11 rounded-xl border border-hairline bg-surface px-3 text-sm text-ink touch-manipulation"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-ink-muted">Hasta</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="min-h-11 rounded-xl border border-hairline bg-surface px-3 text-sm text-ink touch-manipulation"
              />
            </label>
          </div>
        )}
      </section>

      <ResumenPanel data={resumen} />

      <DashboardChart data={performanceData} rangeLabel={rangeLabel} />

      <ProductAnalytics products={products} />
    </AppShell>
  );
}
