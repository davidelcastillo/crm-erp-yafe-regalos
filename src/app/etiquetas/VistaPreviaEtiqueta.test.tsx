/**
 * @jest-environment jsdom
 *
 * El importe de la vista previa se recortaba: `$ 323,00` salía como `$ 323,0(`.
 * La causa era el `<span>` del precio con `whiteSpace: "nowrap"` y sin límite de
 * ancho. Ahora el cuerpo se achica hasta que el texto entra en su caja, con el
 * mismo criterio del PDF (`fitFontSize`): achicar antes que recortar o partir.
 */
import { render, screen } from "@testing-library/react";
import { VistaPreviaEtiqueta, anchoDelTextoEm, cuerpoQueEntraPt } from "./VistaPreviaEtiqueta";
import {
  AMOUNT_MIN_FONT_SIZE_PT,
  BOX_WIDTH_MM,
  CURRENCY_SYMBOL,
  DOLLAR_FONT_SIZE_PT,
  DOLLAR_INSET_MM,
  LABEL_WIDTH_MM,
  PRICE_FONT_SIZE_PT,
  PRICE_GAP_MM,
  formatPrice,
} from "@/lib/label-layout";
import {
  CHICA_PRICE_FONT_SIZE_PT,
  CHICA_PRICE_MAX_WIDTH_MM,
} from "@/lib/label-chica-layout";
import { PRENDA_LABEL_LAYOUTS } from "@/lib/label-prenda-layout";

/** Un importe corto, uno medio y uno largo: los tres tienen que entrar. */
const IMPORTES = [850, 12500, 1234567];

const ptAMm = (puntos: number) => (puntos / 72) * 25.4;

/** Ancho útil del importe de la etiqueta de precio, en mm (el del PDF). */
const ANCHO_UTIL_PRECIO_MM =
  BOX_WIDTH_MM -
  DOLLAR_INSET_MM * 2 -
  PRICE_GAP_MM -
  ptAMm(DOLLAR_FONT_SIZE_PT) * anchoDelTextoEm(CURRENCY_SYMBOL);

/** Píxeles de pantalla por milímetro de la etiqueta dibujada. */
const escalaPxPorMm = (marco: HTMLElement) =>
  Number.parseFloat(marco.style.width) / LABEL_WIDTH_MM;

/** Cuerpo en puntos de un `<span>`, leído de su `font-size` en píxeles. */
const cuerpoPtDelSpan = (span: HTMLElement, escala: number) =>
  (Number.parseFloat(span.style.fontSize) / escala) * (72 / 25.4);

describe("VistaPreviaEtiqueta: el importe entra en su caja", () => {
  it.each(IMPORTES)("el importe de %i se ajusta y no se sale de la caja", (price) => {
    const { container } = render(
      <VistaPreviaEtiqueta tipo="normal" tamano="precio" producto={{ code: "CO-0088", price }} />
    );

    const marco = container.querySelector('[data-etiqueta="precio"]') as HTMLElement;
    const importe = container.querySelector('[data-precio="importe"]') as HTMLElement;
    const texto = formatPrice(price);
    const escala = escalaPxPorMm(marco);

    expect(importe).toHaveTextContent(texto);

    // Lo que ocupa el texto, con el cuerpo que quedó en pantalla, no supera el
    // ancho útil de la caja: no hay recorte ni desborde.
    const anchoTextoPx = anchoDelTextoEm(texto) * Number.parseFloat(importe.style.fontSize);
    expect(anchoTextoPx).toBeLessThanOrEqual(ANCHO_UTIL_PRECIO_MM * escala + 0.01);

    // Ni se agranda por encima del cuerpo del layout, ni se vuelve ilegible.
    const cuerpo = cuerpoPtDelSpan(importe, escala);
    expect(cuerpo).toBeLessThanOrEqual(PRICE_FONT_SIZE_PT + 0.01);
    expect(cuerpo).toBeGreaterThanOrEqual(AMOUNT_MIN_FONT_SIZE_PT);
  });

  it("cuanto más largo el importe, más chico el cuerpo", () => {
    const cuerpo = (price: number) => {
      const { container } = render(
        <VistaPreviaEtiqueta tipo="normal" tamano="precio" producto={{ code: "CO-0088", price }} />
      );
      const marco = container.querySelector('[data-etiqueta="precio"]') as HTMLElement;
      const importe = container.querySelector('[data-precio="importe"]') as HTMLElement;
      return cuerpoPtDelSpan(importe, escalaPxPorMm(marco));
    };

    expect(cuerpo(1234567)).toBeLessThan(cuerpo(12500));
    expect(cuerpo(12500)).toBeLessThan(cuerpo(850));
  });

  it("la ropa y el peluche achican su importe con la misma regla", () => {
    // Ropa mediana: el ancho útil son las dos sangrías del contenido.
    const mediana = PRENDA_LABEL_LAYOUTS.mediana;
    const anchoRopaMm = mediana.widthMm - 2 * mediana.contentPaddingMm;
    // Peluche: el ancho útil del layout de la etiqueta chica.
    const texto = `${CURRENCY_SYMBOL} ${formatPrice(1234567)}`;

    for (const [textoConSigno, anchoMm, cuerpoMax] of [
      [texto, anchoRopaMm, mediana.priceFontSizePt],
      [texto, CHICA_PRICE_MAX_WIDTH_MM, CHICA_PRICE_FONT_SIZE_PT],
    ] as const) {
      const cuerpo = cuerpoQueEntraPt(textoConSigno, anchoMm, cuerpoMax);
      expect(cuerpo).toBeLessThanOrEqual(cuerpoMax);
      expect(anchoDelTextoEm(textoConSigno) * ptAMm(cuerpo)).toBeLessThanOrEqual(anchoMm + 0.01);
      expect(cuerpo).toBeGreaterThanOrEqual(AMOUNT_MIN_FONT_SIZE_PT);
    }

    // Y la vista del peluche lo dibuja con ese cuerpo, no con el del layout.
    const { container } = render(
      <VistaPreviaEtiqueta tipo="peluche" tamano="chica" producto={{ code: "CO-0088", price: 1234567 }} />
    );
    const marco = container.querySelector('[data-etiqueta="peluche"]') as HTMLElement;
    const linea = screen.getByText(texto);
    expect(cuerpoPtDelSpan(linea, escalaPxPorMm(marco))).toBeCloseTo(
      cuerpoQueEntraPt(texto, CHICA_PRICE_MAX_WIDTH_MM, CHICA_PRICE_FONT_SIZE_PT),
      1
    );
  });
});
