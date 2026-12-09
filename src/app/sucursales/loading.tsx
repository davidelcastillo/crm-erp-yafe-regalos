import { AppShell } from "@/components/ui/AppShell";
import { Skeleton } from "@/components/ui/Skeleton";

/**
 * Carga de `/sucursales` (T15, R4): la cáscara real —sidebar cacao, header del
 * celular con su resumen y la navegación— está desde el primer frame, y abajo
 * van las formas de las tarjetas que van a llegar. La página no tiene buscador:
 * el esqueleto tampoco lo inventa.
 */
export default function Loading() {
  return (
    <AppShell title="Sucursales" summary="Cargando…" activeHref="/sucursales">
      {/* Encabezado de escritorio: `h1` y recuento. */}
      <div className="hidden md:block" aria-hidden="true">
        <Skeleton className="h-[34px] w-[220px] rounded-lg" />
        <Skeleton className="mt-2 h-[14px] w-[160px] rounded-lg" />
      </div>

      <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
        <div
          className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-5 xl:grid-cols-3"
          aria-hidden="true"
        >
          {/* Tres tarjetas: la grilla de la página tiene 1, 2 o 3 columnas. */}
          {[0, 1, 2].map((posicion) => (
            <div
              key={posicion}
              data-esqueleto-tarjeta
              className="flex flex-col gap-4 rounded-[18px] border border-hairline bg-surface p-4 md:p-5"
            >
              <div className="flex items-start gap-3">
                <Skeleton className="h-12 w-12 rounded-2xl" />
                <div className="min-w-0 flex-1">
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="mt-2 h-3.5 w-1/3" />
                </div>
              </div>
              <Skeleton className="h-6 w-24 rounded-full" />
              <div className="space-y-2">
                <Skeleton className="h-3.5 w-4/5" />
                <Skeleton className="h-3.5 w-3/5" />
              </div>
              <Skeleton className="mt-auto h-10 w-32 rounded-full" />
            </div>
          ))}
        </div>
      </section>
    </AppShell>
  );
}
