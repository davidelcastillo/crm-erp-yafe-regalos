import { Spinner } from "@/components/ui/Spinner";
import { Skeleton } from "@/components/ui/Skeleton";

/**
 * Esqueleto del tablero: la forma de lo que va a llegar —el saludo, la fila de
 * filtros y las cuatro tarjetas de KPI— adentro de la misma cáscara que el
 * estado cargado (R4). La navegación la dibuja `AppShell`, no este archivo.
 */
export const DashboardLoading = () => (
  <>
    <div aria-hidden="true" className="hidden flex-col gap-2 md:flex">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-4 w-64" />
    </div>

    <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
      <Spinner label="Cargando dashboard..." />
      <div aria-hidden="true" className="mb-5 flex flex-wrap gap-2">
        <Skeleton className="h-11 w-40 rounded-xl" />
        <Skeleton className="h-11 w-24 rounded-xl" />
        <Skeleton className="h-11 w-24 rounded-xl" />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="rounded-[18px] border border-hairline p-4 md:p-5" aria-hidden="true">
            <Skeleton className="h-3 w-3/5" />
            <Skeleton className="mt-3 h-7 w-4/5" />
            <Skeleton className="mt-3 h-3 w-1/3" />
          </div>
        ))}
      </div>
    </section>

    <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5" aria-hidden="true">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="mt-4 h-44 w-full rounded-xl" />
    </section>
  </>
);
