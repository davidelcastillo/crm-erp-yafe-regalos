// src/lib/canales.ts
/**
 * Una sola definición de «canal» (T2, S2 de
 * `odd/tasks/centralizar-sucursales-y-canales.md`).
 *
 * Son dos vocabularios distintos y no se mezclan:
 * - **canales de venta**: filas de `CanalVenta` (de dónde vino el pedido). La
 *   tabla manda en runtime; esta lista es el vocabulario base que se siembra y
 *   el que se documenta para producción.
 * - **canales de publicación**: etiquetas de `PrendaPublicacion` («Publicar en»).
 *
 * Los valores no se cambian: ya están guardados en la base.
 */

/** Canales de venta base (`CanalVenta.name`). */
export const CANALES_VENTA = ["Local", "WhatsApp", "Instagram", "TikTok"] as const;
export type CanalVentaNombre = (typeof CANALES_VENTA)[number];

/** Canales que ofrece «Publicar en». El sistema no publica en ninguno. */
export const CANALES_PUBLICACION = ["Web", "Instagram", "WhatsApp"] as const;
export type CanalPublicacion = (typeof CANALES_PUBLICACION)[number];

/** Canal de publicación que muestra el producto en la vidriera pública. */
export const CANAL_WEB = "Web" satisfies CanalPublicacion;
