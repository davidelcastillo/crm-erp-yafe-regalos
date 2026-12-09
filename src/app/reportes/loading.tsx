import { AppShell } from "@/components/ui/AppShell";
import { Skeleton } from "@/components/ui/Skeleton";
import { Spinner } from "@/components/ui/Spinner";

/**
 * Carga de `/reportes`: la cáscara real desde el primer frame —sidebar y header
 * cacao— con la forma de lo que va a llegar (R4): encabezado, fila de filtros,
 * los cuatro KPIs y la fila de gráficos. Nada de un relleno que después salta.
 */
const KpiSkeleton = () => (
  <div className="min-w-0 rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
    <Skeleton className="h-3.5 w-24" />
    <Skeleton className="mt-3 h-6 w-32 md:h-8" />
    <Skeleton className="mt-3.5 h-3 w-16" />
  </div>
);

export default function ReportesLoading() {
  return (
    <AppShell title="Reportes" summary="Cargando…" activeHref="/reportes">
      <Skeleton className="hidden h-[52px] w-[280px] rounded-xl md:block" />
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Skeleton className="h-[48px] w-full rounded-xl sm:w-[360px]" />
        <Skeleton className="h-[44px] w-full rounded-full sm:w-[152px]" />
      </div>
      <Spinner label="Cargando reportes..." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
        <KpiSkeleton />
        <KpiSkeleton />
        <KpiSkeleton />
        <KpiSkeleton />
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] md:gap-5">
        <Skeleton className="h-[280px] rounded-[18px]" />
        <Skeleton className="h-[280px] rounded-[18px]" />
      </div>
    </AppShell>
  );
}
