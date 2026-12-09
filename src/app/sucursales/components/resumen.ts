/**
 * Recuento real de la cáscara: la página no tiene otros números que mostrar
 * (ventas del día, stock y pedidos por sucursal no se calculan acá).
 */
export const resumenDeSucursales = (branches: { isActive: boolean }[]) => {
  const activas = branches.filter((branch) => branch.isActive).length;
  return `${activas} ${activas === 1 ? "sucursal activa" : "sucursales activas"}`;
};
