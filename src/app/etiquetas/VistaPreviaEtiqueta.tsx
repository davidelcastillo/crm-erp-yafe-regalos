// src/app/etiquetas/VistaPreviaEtiqueta.tsx
"use client";

import {
  BOX_BORDER_COLOR,
  BOX_BORDER_WIDTH_MM,
  BOX_COLOR,
  BOX_LEFT_MM,
  BOX_WIDTH_MM,
  CODE_BOX_HEIGHT_MM,
  CODE_BOX_RADIUS_MM,
  CODE_BOX_TOP_MM,
  CODE_FONT_SIZE_PT,
  CODE_MAX_WIDTH_RATIO,
  CODE_TEXT_COLOR,
  CURRENCY_SYMBOL,
  DOLLAR_FONT_SIZE_PT,
  DOLLAR_INSET_MM,
  HANDLE_MIN_FONT_SIZE_PT,
  HANDLE_TEXT,
  HANDLE_TOP_MM,
  LABEL_BACKGROUND_COLOR,
  LABEL_HEIGHT_MM,
  LABEL_WIDTH_MM,
  PRICE_BOX_HEIGHT_MM,
  PRICE_BOX_RADIUS_MM,
  PRICE_BOX_TOP_MM,
  PRICE_FONT_SIZE_PT,
  PRICE_GAP_MM,
  PRICE_TEXT_COLOR,
  TEXT_COLOR,
  formatPrice,
} from "@/lib/label-layout";
import {
  CHICA_BORDER_WIDTH_MM,
  CHICA_BRAND_FONT_SIZE_PT,
  CHICA_BRAND_TOP_MM,
  CHICA_CODE_FONT_SIZE_PT,
  CHICA_CODE_PREFIX,
  CHICA_CODE_TOP_MM,
  CHICA_CORNER_RADIUS_MM,
  CHICA_HOLE_BORDER_WIDTH_MM,
  CHICA_HOLE_CENTER_TOP_MM,
  CHICA_HOLE_COLOR,
  CHICA_HOLE_RADIUS_MM,
  CHICA_LABEL_BACKGROUND_COLOR,
  CHICA_LABEL_BORDER_COLOR,
  CHICA_LABEL_HEIGHT_MM,
  CHICA_LABEL_WIDTH_MM,
  CHICA_LOGO_SIZE_MM,
  CHICA_LOGO_TOP_MM,
  CHICA_PRICE_FONT_SIZE_PT,
  CHICA_PRICE_MAX_WIDTH_MM,
  CHICA_PRICE_TEXT_COLOR,
  CHICA_PRICE_TOP_MM,
  CHICA_TEXT_COLOR,
} from "@/lib/label-chica-layout";
import {
  PRENDA_BRAND_TEXT,
  PRENDA_CODE_PREFIX,
  PRENDA_HOLE_FILL_COLOR,
  PRENDA_LABEL_BACKGROUND_COLOR,
  PRENDA_LABEL_BORDER_COLOR,
  PRENDA_LABEL_LAYOUTS,
  PRENDA_TALLE_PREFIX,
  PRENDA_TEXT_COLOR,
  PRENDA_UNICA_COLOR,
  PRENDA_UNICA_TEXT,
  PRENDA_VARIANTE_PREFIX,
  prendaTextTops,
} from "@/lib/label-prenda-layout";
import { PDF_BRAND_COLOR } from "@/lib/pdf-brand";

import type { ReactNode } from "react";

/**
 * Vista previa de la etiqueta que imprime el sistema (paso 3 del pedido del
 * dueño): no es un dibujo aparte, es la geometría de `label-layout`,
 * `label-prenda-layout` y `label-chica-layout` puesta en pantalla.
 *
 * Las medidas se leen de esos módulos en milímetros y acá se pasan a píxeles con
 * una única escala: la etiqueta se dibuja a su medida real y se agranda hasta el
 * ancho de la vista. Ninguna medida está copiada a mano.
 */

/** 96 píxeles por pulgada: píxeles de pantalla por milímetro real. */
const PX_POR_MM = 96 / 25.4;

/**
 * Avance de los glifos del importe, en em: los dígitos de la fuente del sistema
 * son tabulares (todos del mismo ancho) y los separadores de miles y la coma
 * son más angostos. Con esto alcanza para achicar el importe hasta que entre,
 * porque el ancho del texto es proporcional al cuerpo.
 */
const AVANCE_DIGITO_EM = 0.556;
const AVANCE_SEPARADOR_EM = 0.278;

/** Ancho del texto en em, con la métrica de arriba. */
export const anchoDelTextoEm = (texto: string) =>
  [...texto].reduce(
    (total, caracter) =>
      total + (/[0-9]/.test(caracter) ? AVANCE_DIGITO_EM : AVANCE_SEPARADOR_EM),
    0
  );

/**
 * Cuerpo (pt) con el que `texto` entra en `anchoUtilMm` sin pasar de
 * `cuerpoMaxPt`. Es el mismo criterio de `fitFontSize` en el PDF: el cuerpo que
 * entra es el ancho útil dividido el ancho del texto a 1 em. Se achica antes
 * que recortar o partir el importe en dos líneas.
 */
export const cuerpoQueEntraPt = (texto: string, anchoUtilMm: number, cuerpoMaxPt: number) =>
  Math.min(cuerpoMaxPt, (anchoUtilMm / Math.max(anchoDelTextoEm(texto), 1e-6)) * (72 / 25.4));

/** Ancho de la vista previa para la etiqueta más ancha (la prenda grande). */
const ANCHO_VISTA_PX = 180;
/**
 * Una sola escala para las cuatro medidas: así la prenda grande se ve más grande
 * que la mediana en la pantalla, igual que en la hoja.
 */
const ESCALA_VISTA =
  ANCHO_VISTA_PX /
  (Math.max(LABEL_WIDTH_MM, CHICA_LABEL_WIDTH_MM, PRENDA_LABEL_LAYOUTS.grande.widthMm) * PX_POR_MM);

/** Lo mínimo que la vista necesita del producto elegido. */
export interface ProductoEnVista {
  code: string;
  price: number;
}

/** El talle que imprime la etiqueta de prenda, tal como lo devuelve `getPrenda`. */
export interface PrendaEnVista {
  talle: string;
  variante: string | null;
  esUnica: boolean;
}

export interface VistaPreviaEtiquetaProps {
  tipo: "normal" | "ropa" | "peluche";
  tamano: "precio" | "grande" | "mediana" | "chica";
  producto: ProductoEnVista | null;
  /** Datos de la prenda: sin ellos el bloque de talle y tela queda en guiones. */
  prenda?: PrendaEnVista | null;
}

/** Medida de la etiqueta según el tipo y el tamaño elegidos. */
function medidas(tipo: VistaPreviaEtiquetaProps["tipo"], tamano: VistaPreviaEtiquetaProps["tamano"]) {
  if (tipo === "ropa") {
    const prenda = PRENDA_LABEL_LAYOUTS[tamano === "grande" ? "grande" : "mediana"];
    return { anchoMm: prenda.widthMm, altoMm: prenda.heightMm };
  }
  if (tipo === "peluche") {
    return { anchoMm: CHICA_LABEL_WIDTH_MM, altoMm: CHICA_LABEL_HEIGHT_MM };
  }
  return { anchoMm: LABEL_WIDTH_MM, altoMm: LABEL_HEIGHT_MM };
}

/** La frutilla vectorial del PDF (`src/lib/utils/pdf-logo.ts`), con sus colores. */
const Frutilla = ({ tamanoPx }: { tamanoPx: number }) => (
  <svg width={tamanoPx} height={tamanoPx} viewBox="0 0 100 100" aria-hidden="true">
    <path
      d="M50 94 C30 86 14 64 16 46 C18 32 32 28 50 33 C68 28 82 32 84 46 C86 64 70 86 50 94 Z"
      fill={PDF_BRAND_COLOR.strawberry}
    />
    <path
      d="M50 36 C44 30 34 30 28 33 C34 26 42 24 47 26 C46 20 48 14 50 10 C52 14 54 20 53 26 C58 24 66 26 72 33 C66 30 56 30 50 36 Z"
      fill={PDF_BRAND_COLOR.cacao}
    />
    {[
      { cx: 38, cy: 54 },
      { cx: 62, cy: 54 },
      { cx: 50, cy: 74 },
    ].map((lunar) => (
      <circle
        key={`${lunar.cx}-${lunar.cy}`}
        cx={lunar.cx}
        cy={lunar.cy}
        r="6"
        fill={PDF_BRAND_COLOR.cream}
      />
    ))}
  </svg>
);

export function VistaPreviaEtiqueta({
  tipo,
  tamano,
  producto,
  prenda = null,
}: VistaPreviaEtiquetaProps) {
  const { anchoMm, altoMm } = medidas(tipo, tamano);
  /** Milímetros reales → píxeles de esta vista, con la escala compartida. */
  const px = (mm: number) => mm * PX_POR_MM * ESCALA_VISTA;
  /** Puntos tipográficos del PDF → píxeles de esta vista. */
  const pt = (puntos: number) => (puntos / 72) * 96 * ESCALA_VISTA;

  const marco = {
    position: "relative" as const,
    width: px(anchoMm),
    height: px(altoMm),
    overflow: "hidden" as const,
  };

  if (tipo === "normal") {
    const importe = formatPrice(producto?.price ?? 0);
    return (
      <div
        data-etiqueta="precio"
        style={{ ...marco, background: LABEL_BACKGROUND_COLOR }}
      >
        {/* Sin producto la etiqueta sale en blanco, igual que el PDF. */}
        {producto && (
          <>
            <Capsula
              x={px(BOX_LEFT_MM)}
              y={px(CODE_BOX_TOP_MM)}
              ancho={px(BOX_WIDTH_MM)}
              alto={px(CODE_BOX_HEIGHT_MM)}
              radio={px(CODE_BOX_RADIUS_MM)}
              borde={px(BOX_BORDER_WIDTH_MM)}
            >
              <span
                className="truncate font-bold"
                style={{
                  fontSize: pt(CODE_FONT_SIZE_PT),
                  color: CODE_TEXT_COLOR,
                  whiteSpace: "nowrap",
                  maxWidth: px(BOX_WIDTH_MM * CODE_MAX_WIDTH_RATIO),
                }}
              >
                {producto.code}
              </span>
            </Capsula>

            <Capsula
              x={px(BOX_LEFT_MM)}
              y={px(PRICE_BOX_TOP_MM)}
              ancho={px(BOX_WIDTH_MM)}
              alto={px(PRICE_BOX_HEIGHT_MM)}
              radio={px(PRICE_BOX_RADIUS_MM)}
              borde={px(BOX_BORDER_WIDTH_MM)}
              sangria={px(DOLLAR_INSET_MM)}
              centrado={false}
            >
              <span style={{ fontSize: pt(DOLLAR_FONT_SIZE_PT), color: TEXT_COLOR }}>
                {CURRENCY_SYMBOL}
              </span>
              {/* El importe entra en su caja: se achica el cuerpo hasta que el
                  texto entra en el ancho útil, igual que el PDF, en vez de
                  recortarlo. El ancho útil es el que calcula el PDF: la caja
                  menos las dos sangrías, el `$` (que comparte el avance de un
                  dígito) y la separación. */}
              <span
                data-precio="importe"
                className="font-bold tabular-nums"
                style={{
                  fontSize: pt(
                    cuerpoQueEntraPt(
                      importe,
                      BOX_WIDTH_MM -
                        DOLLAR_INSET_MM * 2 -
                        PRICE_GAP_MM -
                        ((DOLLAR_FONT_SIZE_PT / 72) * 25.4 * AVANCE_DIGITO_EM),
                      PRICE_FONT_SIZE_PT
                    )
                  ),
                  color: PRICE_TEXT_COLOR,
                  marginLeft: px(PRICE_GAP_MM),
                  whiteSpace: "nowrap",
                }}
              >
                {importe}
              </span>
            </Capsula>

            <Linea
              y={px(HANDLE_TOP_MM)}
              ancho={px(BOX_WIDTH_MM)}
              izquierda={px(BOX_LEFT_MM)}
              alto={px(LABEL_HEIGHT_MM - HANDLE_TOP_MM)}
              tamano={pt(HANDLE_MIN_FONT_SIZE_PT)}
              color={TEXT_COLOR}
              clase="font-display italic"
            >
              {HANDLE_TEXT}
            </Linea>
          </>
        )}
      </div>
    );
  }

  if (tipo === "peluche") {
    const centro = px(CHICA_LABEL_WIDTH_MM / 2);
    const radio = px(CHICA_HOLE_RADIUS_MM);
    // Las líneas de texto van con el ancho útil del layout (30 − 3 a cada lado).
    const anchoLineas = px(CHICA_PRICE_MAX_WIDTH_MM);
    const margenLineas = px((CHICA_LABEL_WIDTH_MM - CHICA_PRICE_MAX_WIDTH_MM) / 2);
    return (
      <div
        data-etiqueta="peluche"
        style={{
          ...marco,
          background: CHICA_LABEL_BACKGROUND_COLOR,
          border: `${px(CHICA_BORDER_WIDTH_MM)}px solid ${CHICA_LABEL_BORDER_COLOR}`,
          borderRadius: px(CHICA_CORNER_RADIUS_MM),
        }}
      >
        {/* Agujero troquelado: aro rosa sobre el crema. */}
        <span
          style={{
            position: "absolute",
            left: centro - radio,
            top: px(CHICA_HOLE_CENTER_TOP_MM) - radio,
            width: radio * 2,
            height: radio * 2,
            borderRadius: "50%",
            border: `${px(CHICA_HOLE_BORDER_WIDTH_MM)}px solid ${CHICA_HOLE_COLOR}`,
          }}
        />
        <span
          style={{
            position: "absolute",
            left: centro - px(CHICA_LOGO_SIZE_MM) / 2,
            top: px(CHICA_LOGO_TOP_MM),
          }}
        >
          <Frutilla tamanoPx={px(CHICA_LOGO_SIZE_MM)} />
        </span>

        <Linea
          y={px(CHICA_BRAND_TOP_MM)}
          ancho={anchoLineas}
          izquierda={margenLineas}
          tamano={pt(CHICA_BRAND_FONT_SIZE_PT)}
          color={CHICA_TEXT_COLOR}
          clase="font-display italic"
        >
          {HANDLE_TEXT}
        </Linea>

        {producto && (
          <>
            <Linea
              y={px(CHICA_CODE_TOP_MM)}
              ancho={anchoLineas}
              izquierda={margenLineas}
              tamano={pt(CHICA_CODE_FONT_SIZE_PT)}
              color={CHICA_TEXT_COLOR}
            >
              {CHICA_CODE_PREFIX + producto.code}
            </Linea>
            <Linea
              y={px(CHICA_PRICE_TOP_MM)}
              ancho={anchoLineas}
              izquierda={margenLineas}
              tamano={pt(
                cuerpoQueEntraPt(
                  `${CURRENCY_SYMBOL} ${formatPrice(producto.price)}`,
                  CHICA_PRICE_MAX_WIDTH_MM,
                  CHICA_PRICE_FONT_SIZE_PT
                )
              )}
              color={CHICA_PRICE_TEXT_COLOR}
              clase="font-bold tabular-nums"
            >
              {`${CURRENCY_SYMBOL} ${formatPrice(producto.price)}`}
            </Linea>
          </>
        )}
      </div>
    );
  }

  const prendaLayout = PRENDA_LABEL_LAYOUTS[tamano === "grande" ? "grande" : "mediana"];
  const centro = px(prendaLayout.widthMm / 2);
  const radioAgujero = px(prendaLayout.holeRadiusMm);
  const tops = prendaTextTops(prendaLayout, Boolean(prenda?.variante));
  const anchoLineas = px(prendaLayout.widthMm - 2 * prendaLayout.contentPaddingMm);
  const talle = prenda?.talle ?? "—";
  const variante = prenda?.variante ?? null;

  return (
    <div
      data-etiqueta="prenda"
      style={{
        ...marco,
        background: PRENDA_LABEL_BACKGROUND_COLOR,
        border: `${px(prendaLayout.borderWidthMm)}px solid ${PRENDA_LABEL_BORDER_COLOR}`,
        borderRadius: px(prendaLayout.cornerRadiusMm),
      }}
    >
      <span
        style={{
          position: "absolute",
          left: centro - radioAgujero,
          top: px(prendaLayout.holeCenterTopMm) - radioAgujero,
          width: radioAgujero * 2,
          height: radioAgujero * 2,
          borderRadius: "50%",
          background: PRENDA_HOLE_FILL_COLOR,
          // El PDF dibuja el agujero de la prenda con 0,3 mm de borde cacao.
          border: `${px(0.3)}px solid ${PRENDA_LABEL_BORDER_COLOR}`,
        }}
      />
      <span
        style={{
          position: "absolute",
          left: centro - px(prendaLayout.logoSizeMm) / 2,
          top: px(prendaLayout.logoTopMm),
        }}
      >
        <Frutilla tamanoPx={px(prendaLayout.logoSizeMm)} />
      </span>

      <Linea
        y={px(prendaLayout.brandTopMm)}
        ancho={anchoLineas}
        izquierda={px(prendaLayout.contentPaddingMm)}
        tamano={pt(prendaLayout.brandFontSizePt)}
        color={PRENDA_TEXT_COLOR}
        clase="font-display italic"
      >
        {PRENDA_BRAND_TEXT}
      </Linea>

      {producto && (
        <>
          <Linea
            y={px(tops.code)}
            ancho={anchoLineas}
            izquierda={px(prendaLayout.contentPaddingMm)}
            tamano={pt(prendaLayout.lineFontSizePt)}
            color={PRENDA_TEXT_COLOR}
          >
            {PRENDA_CODE_PREFIX + producto.code}
          </Linea>
          <Linea
            y={px(tops.talle)}
            ancho={anchoLineas}
            izquierda={px(prendaLayout.contentPaddingMm)}
            tamano={pt(prendaLayout.lineFontSizePt)}
            color={PRENDA_TEXT_COLOR}
          >
            {PRENDA_TALLE_PREFIX + talle}
          </Linea>
          {tops.variante !== null && (
            <Linea
              y={px(tops.variante)}
              ancho={anchoLineas}
              izquierda={px(prendaLayout.contentPaddingMm)}
              tamano={pt(prendaLayout.lineFontSizePt)}
              color={PRENDA_TEXT_COLOR}
            >
              {PRENDA_VARIANTE_PREFIX + (variante ?? "—")}
            </Linea>
          )}
          <Linea
            y={px(tops.price)}
            ancho={anchoLineas}
            izquierda={px(prendaLayout.contentPaddingMm)}
            tamano={pt(
              cuerpoQueEntraPt(
                `${CURRENCY_SYMBOL} ${formatPrice(producto.price)}`,
                prendaLayout.widthMm - 2 * prendaLayout.contentPaddingMm,
                prendaLayout.priceFontSizePt
              )
            )}
            color={PRENDA_TEXT_COLOR}
            clase="font-bold tabular-nums"
          >
            {`${CURRENCY_SYMBOL} ${formatPrice(producto.price)}`}
          </Linea>
          {prenda?.esUnica && (
            <Linea
              y={px(prendaLayout.unicaTopMm)}
              ancho={anchoLineas}
              izquierda={px(prendaLayout.contentPaddingMm)}
              tamano={pt(prendaLayout.unicaFontSizePt)}
              color={PRENDA_UNICA_COLOR}
              clase="font-bold"
            >
              {PRENDA_UNICA_TEXT}
            </Linea>
          )}
        </>
      )}
    </div>
  );
}

/** Caja redondeada de la etiqueta de precio: rosa con borde cacao. */
function Capsula({
  x,
  y,
  ancho,
  alto,
  radio,
  borde,
  sangria = 0,
  centrado = true,
  children,
}: {
  x: number;
  y: number;
  ancho: number;
  alto: number;
  radio: number;
  borde: number;
  sangria?: number;
  /** El código va centrado; el `$` con el importe, pegado a su sangría. */
  centrado?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: ancho,
        height: alto,
        borderRadius: radio,
        border: `${borde}px solid ${BOX_BORDER_COLOR}`,
        background: BOX_COLOR,
        display: "flex",
        alignItems: "center",
        justifyContent: centrado ? "center" : "flex-start",
        paddingLeft: sangria,
        overflow: "hidden",
      }}
    >
      {children}
    </div>
  );
}

/** Línea de texto centrada, con su borde superior en `y`. */
function Linea({
  y,
  ancho,
  izquierda = 0,
  alto,
  tamano,
  color,
  clase = "",
  children,
}: {
  y: number;
  ancho: number;
  izquierda?: number;
  /** Alto de la banda, para centrar la línea dentro (el handle del PDF). */
  alto?: number;
  tamano: number;
  color: string;
  clase?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={`${clase} block truncate`}
      style={{
        position: "absolute",
        left: izquierda,
        top: y,
        width: ancho,
        height: alto,
        textAlign: "center",
        fontSize: tamano,
        color,
        lineHeight: 1.15,
      }}
    >
      {children}
    </span>
  );
}
