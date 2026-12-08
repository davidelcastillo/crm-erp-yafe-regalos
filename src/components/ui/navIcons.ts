/**
 * Los trazos de navegación del sistema v2 (`polkalinas-sistema-v2`): un dibujo
 * por destino, caja de 24, trazo 2, sin relleno. La cáscara de escritorio, el
 * menú ☰ y la barra del celular comparten este mapa a propósito: el ícono de un
 * destino no cambia de forma según el ancho de la pantalla.
 */
export const ICONO_NAV = {
  dashboard: "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z",
  compras: "M3 4h2l2.5 11h10L20 7H6.5 M9 20h.01 M17 20h.01",
  ventas: "M6 8h12l-1 12H7L6 8z M9 8V6a3 3 0 0 1 6 0v2",
  pedidos: "M9 3h6v3H9z M7 4.5H5V21h14V4.5h-2 M8 11h8 M8 15h5",
  inventario: "M3 12V4h8l10 10-8 8L3 12z M7.5 7.5h.01",
  reportes: "M4 20V10 M10 20V4 M16 20v-8 M22 20H2",
  sucursales: "M3 9l2-5h14l2 5z M4 9v11h16V9 M10 20v-5h4v5",
  /** Acción del submenú de Ventas (no es una ruta: abre el modal de caja). */
  caja: "M3 7h18v10H3z M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z M6 10v4 M18 10v4",
} as const;

/** El ícono de cada ruta, para las navegaciones que se pintan por `href`. */
export const ICONO_DE_RUTA: Record<string, string> = {
  "/dashboard": ICONO_NAV.dashboard,
  "/compras": ICONO_NAV.compras,
  "/ventas": ICONO_NAV.ventas,
  "/ventas/pedidos": ICONO_NAV.pedidos,
  "/inventario": ICONO_NAV.inventario,
  "/reportes": ICONO_NAV.reportes,
  "/sucursales": ICONO_NAV.sucursales,
};
