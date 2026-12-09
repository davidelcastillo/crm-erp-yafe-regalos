// src/app/sucursales/page.tsx
import { getBranches } from "@/app/actions/branch";
import { AppShell, CLASE_MENU } from "@/components/ui/AppShell";
import type { Branch } from "@prisma/client";
import Link from "next/link";
import { resumenDeSucursales } from "./components/resumen";
import { SucursalesVista } from "./components/SucursalesVista";

export const dynamic = "force-dynamic";

export default async function SucursalesPage() {
  // El proxy ya protege las rutas internas (solo admins llegan acá).
  // NO llamar hasUserRole aquí: getUser() dispara el refresh de sesión y
  // escribir cookies no está permitido en un Server Component en render
  // (Next 16: "Cookies can only be modified in a Server Action or Route
  // Handler"). Ese refresh debe ocurrir en el middleware (proxy.ts).

  const result = await getBranches();
  const branches: Branch[] = result.success && result.data ? result.data : [];

  // Resumen de la cáscara (R6): lo que devolvió la consulta, nunca un número
  // fijo. Es el subtítulo de la barra cacao y el del `h1` de escritorio.
  const resumen = resumenDeSucursales(branches);

  return (
    <AppShell
      title="Sucursales"
      summary={resumen}
      activeHref="/sucursales"
      // `/clientes` no está en la barra inferior: en el celular se entra por el
      // menú ☰, igual que antes desde el menú del encabezado.
      menuItems={
        <Link href="/clientes" className={CLASE_MENU}>
          Clientes
        </Link>
      }
    >
      <SucursalesVista branches={branches} resumen={resumen} />
    </AppShell>
  );
}
