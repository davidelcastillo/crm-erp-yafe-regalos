/**
 * Formato de montos y números en es-AR (S18): miles con punto, decimales con
 * coma, y sin centavos cuando el valor es entero.
 */
import { formatearMonto, formatearNumero } from "./format";

describe("formatearMonto", () => {
  it("no agrega centavos a un monto entero", () => {
    expect(formatearMonto(17500)).toBe("$ 17.500");
  });

  it("usa coma decimal con dos dígitos", () => {
    expect(formatearMonto(1234.56)).toBe("$ 1.234,56");
  });

  it("completa a dos decimales un valor de un decimal", () => {
    expect(formatearMonto(1234.5)).toBe("$ 1.234,50");
  });

  it("agrupa los millones con puntos", () => {
    expect(formatearMonto(2846300)).toBe("$ 2.846.300");
  });

  it("muestra el cero sin decimales", () => {
    expect(formatearMonto(0)).toBe("$ 0");
  });

  it("conserva el signo del monto negativo", () => {
    expect(formatearMonto(-1234.5)).toBe("$ -1.234,50");
  });
});

describe("formatearNumero", () => {
  it("agrupa los miles sin el símbolo de moneda", () => {
    expect(formatearNumero(17500)).toBe("17.500");
  });

  it("usa coma decimal en cantidades con fracción", () => {
    expect(formatearNumero(1250.5)).toBe("1.250,50");
  });
});
