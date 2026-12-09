/**
 * Formato de montos y números en es-AR (S18): miles con punto, decimales con
 * coma, y sin centavos cuando el valor es entero.
 */

function agrupar(valor: number): string {
  const decimales = valor % 1 === 0 ? 0 : 2;

  return new Intl.NumberFormat("es-AR", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: 2,
  }).format(valor);
}

export function formatearMonto(valor: number): string {
  return `$ ${agrupar(valor)}`;
}

export function formatearNumero(valor: number): string {
  return agrupar(valor);
}
