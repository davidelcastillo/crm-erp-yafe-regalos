import { AppShell } from "@/components/ui/AppShell";
import { Skeleton } from "@/components/ui/Skeleton";
import { Spinner } from "@/components/ui/Spinner";

/**
 * Carga de `/clientes` (R4): la cáscara real —sidebar cacao y header del celular
 * con su resumen— está desde el primer frame, y abajo van las formas del
 * encabezado, del buscador y de las tarjetas que van a llegar.
 */
export default function Loading() {
  return (
    <AppShell title="Clientes" summary="Cargando…" activeHref="/clientes">
      <div className="hidden md:block" aria-hidden="true">
        <Skeleton className="h-[34px] w-[200px] rounded-lg" />
        <Skeleton className="mt-2 h-[14px] w-[240px] rounded-lg" />
      </div>

      <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
        <div aria-hidden="true">
          <Skeleton className="h-11 rounded-xl" />
        </div>
        <Spinner label="Cargando clientes..." />
        <div className="mt-6 space-y-4" aria-hidden="true">
          <Skeleton className="h-[88px] rounded-2xl" />
          <Skeleton className="h-[88px] rounded-2xl" />
          <Skeleton className="h-[88px] rounded-2xl" />
        </div>
      </section>
    </AppShell>
  );
}
