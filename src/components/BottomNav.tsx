"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icono } from "@/components/ui/AppShell";
import { ICONO_DE_RUTA } from "@/components/ui/navIcons";

// Cinco destinos: «Reportes» y «Sucursales» se entran desde el dashboard
// (pedido del dueño), así la barra queda liviana en el celular.
// «Clientes» no está: se entra desde el botón del encabezado de /sucursales (S6).
// El ícono sale del mismo mapa que la cáscara (`navIcons.ts`): el dibujo de un
// destino no cambia de forma según el ancho, solo de tamaño (22 acá, 20 allá).
const navItems = [
  { href: "/dashboard", label: "Dashboard", icon: ICONO_DE_RUTA["/dashboard"] },
  { href: "/compras", label: "Compras", icon: ICONO_DE_RUTA["/compras"] },
  { href: "/ventas", label: "Ventas", icon: ICONO_DE_RUTA["/ventas"] },
  { href: "/ventas/pedidos", label: "Pedidos", icon: ICONO_DE_RUTA["/ventas/pedidos"] },
  { href: "/inventario", label: "Inventario", icon: ICONO_DE_RUTA["/inventario"] },
];

/** Rutas que ya traen su propia navegación de escritorio (la barra cacao de la
 *  cáscara). Coincidencia exacta a propósito: las rutas sin cáscara
 *  (`/inventario/control`, `/inventario/inactivos`, `/ventas/pedidos`) siguen
 *  usando esta barra en escritorio, porque el `☰` del encabezado es
 *  `md:hidden`. */
const RUTAS_CON_NAV_LATERAL = [
  "/dashboard",
  "/compras",
  "/ventas/pedidos",
  "/inventario",
  "/ventas",
  "/reportes",
  "/sucursales",
  "/etiquetas",
  "/inventario/movimientos",
  "/inventario/control",
  "/auditoria",
  "/ventas/cierres",
];

export default function BottomNav() {
  const pathname = usePathname();

  if (
    pathname.startsWith("/sucursal/") ||
    pathname.startsWith("/polkalinas") ||
    pathname === "/login" ||
    pathname === "/unauthorized"
  ) {
    return null;
  }

  // En escritorio la barra inferior solo sobra donde ya hay navegación propia.
  const ocultaEnEscritorio = RUTAS_CON_NAV_LATERAL.includes(pathname);

  return (
    <>
      <nav
        className={`glass-nav fixed bottom-0 left-0 right-0 border-t border-white/80 shadow-[0_-2px_10px_rgba(0,0,0,0.05)] z-50 ${
          ocultaEnEscritorio ? "md:hidden" : ""
        }`}
      >
        <div className="flex justify-around items-center h-16 max-w-lg mx-auto">
          {navItems.map((item) => {
            // Ruta más específica primero: en /ventas/pedidos gana «Pedidos»
            // y no se marcan los dos.
            const coincide = (ruta: string) =>
              pathname === ruta || pathname.startsWith(`${ruta}/`);
            const isActive =
              coincide(item.href) &&
              !navItems.some(
                (otro) => otro.href.length > item.href.length && coincide(otro.href)
              );
            // El activo se marca con el circulo de marca detras del icono (texto oscuro sobre el degradé claro).
            const linkClassName = `flex flex-col items-center justify-center flex-1 h-full transition-all duration-200 ease-in-out ${isActive ? "text-ink" : "text-ink-muted hover:text-ink-body"}`;
            const spanClassName = `text-xs mt-1 font-medium ${isActive ? "text-ink" : "text-ink-muted"}`;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={linkClassName}
                aria-current={isActive ? "page" : undefined}
              >
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-full ${
                    isActive ? "brand-gradient" : ""
                  }`}
                >
                  <Icono d={item.icon} className="h-[22px] w-[22px]" />
                </span>
                <span className={spanClassName}>
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
