/**
 * Datos de /auditoria (S16). La vista **no** tiene tabla propia: unifica en
 * memoria lo que ya está registrado en cuatro orígenes y lo filtra. Los tipos
 * de acá son los campos que la vista realmente lee, no las filas completas.
 */
import { formatearNumero } from '@/lib/format';

export type OrigenDeRegistro = 'VENTA' | 'COMPRA' | 'CAJA' | 'STOCK';

export type RegistroDeAuditoria = {
  /** Único entre orígenes: los id se repiten de una tabla a otra. */
  clave: string;
  origen: OrigenDeRegistro;
  /** ISO 8601. */
  fecha: string;
  titulo: string;
  detalle: string;
  sucursal: string;
  /** `null` cuando el origen no guarda quién lo hizo: ventas y compras. */
  autor: string | null;
  /** Plata del registro; `null` en stock, que se mide en unidades. */
  monto: number | null;
};

export const ETIQUETA_ORIGEN: Record<OrigenDeRegistro, string> = {
  VENTA: 'Venta',
  COMPRA: 'Compra',
  CAJA: 'Caja',
  STOCK: 'Stock',
};

/** Fondo del badge con su palabra al lado: el tipo nunca queda solo en el color. */
export const CLASE_ORIGEN: Record<OrigenDeRegistro, string> = {
  VENTA: 'bg-positive-surface text-positive',
  COMPRA: 'bg-warning-surface text-warning',
  CAJA: 'bg-neutral-surface text-neutral-ink',
  STOCK: 'bg-brand-rosa/40 text-ink',
};

export const FILTROS_DE_ORIGEN = [
  { id: 'TODO', etiqueta: 'Todo' },
  { id: 'VENTA', etiqueta: 'Ventas' },
  { id: 'COMPRA', etiqueta: 'Compras' },
  { id: 'CAJA', etiqueta: 'Caja' },
  { id: 'STOCK', etiqueta: 'Stock' },
] as const;

export type FiltroDeOrigen = (typeof FILTROS_DE_ORIGEN)[number]['id'];

/** Campos crudos que llegan de cada consulta existente. Las fechas llegan como
 *  `Date` en la acción y como ISO al cliente; los `Decimal` de Prisma, como
 *  objeto en la acción y como texto al cliente. Las dos formas se aceptan. */
type VentaCruda = {
  id: number;
  date: string | Date;
  totalAmount: unknown;
  paymentMethod?: string;
  branch?: { name: string } | null;
  items?: { quantity: number }[];
};

type CompraCruda = {
  id: number;
  date: string | Date;
  totalAmount: unknown;
  branch?: { name: string } | null;
  items?: { quantity: number }[];
};

type CajaCruda = {
  id: number;
  date: string | Date;
  type: string;
  method?: string;
  amount: unknown;
  description?: string | null;
  performedBy?: string | null;
  branchId: number;
  branch?: { name: string } | null;
};

type StockCrudo = {
  id: number;
  createdAt: string | Date;
  movementType: string;
  quantity: number;
  performedBy?: string | null;
  branch?: { name: string } | null;
  product?: { name: string } | null;
};

export interface FuentesDeAuditoria {
  ventas: VentaCruda[];
  compras: CompraCruda[];
  movimientosDeCaja: CajaCruda[];
  movimientosDeStock: StockCrudo[];
  /** id → nombre: la consulta de caja no trae la sucursal, solo su id. */
  nombresDeSucursal?: Record<number, string>;
}

const SIN_SUCURSAL = 'Sin sucursal';

/** Prisma serializa los `Decimal` como texto: `Number` sirve para las dos formas. */
const numero = (valor: unknown) => Number(valor ?? 0);

/** ISO 8601 a partir de la fecha de la acción (`Date`) o del cliente (texto). */
const iso = (fecha: string | Date) => (typeof fecha === 'string' ? fecha : fecha.toISOString());

const MEDIOS: Record<string, string> = {
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia',
  MIXTO: 'Mixto',
};

const MOVIMIENTOS: Record<string, string> = {
  ENTRY: 'Entrada',
  EXIT: 'Salida',
  TRANSFER_IN: 'Transferencia recibida',
  TRANSFER_OUT: 'Transferencia enviada',
  ADJUSTMENT: 'Ajuste',
};

const unidades = (cantidad: number) =>
  `${formatearNumero(cantidad)} ${cantidad === 1 ? 'unidad' : 'unidades'}`;

const items = (cantidad: number) => `${formatearNumero(cantidad)} ${cantidad === 1 ? 'ítem' : 'ítems'}`;

/**
 * Arma la lista unificada, de lo más nuevo a lo más viejo. Cada origen aporta lo
 * que tiene: ventas y compras no registran autor (no existe el campo), así que
 * `autor` queda en `null` y la fila lo dice.
 */
export const unificarAuditoria = ({
  ventas,
  compras,
  movimientosDeCaja,
  movimientosDeStock,
  nombresDeSucursal = {},
}: FuentesDeAuditoria): RegistroDeAuditoria[] => {
  const registros: RegistroDeAuditoria[] = [
    ...ventas.map((venta) => ({
      clave: `venta-${venta.id}`,
      origen: 'VENTA' as const,
      fecha: iso(venta.date),
      titulo: `Venta #${venta.id}`,
      detalle: [
        items(venta.items?.length ?? 0),
        MEDIOS[venta.paymentMethod ?? ''] ?? venta.paymentMethod,
      ]
        .filter(Boolean)
        .join(' · '),
      sucursal: venta.branch?.name ?? SIN_SUCURSAL,
      autor: null,
      monto: numero(venta.totalAmount),
    })),
    ...compras.map((compra) => ({
      clave: `compra-${compra.id}`,
      origen: 'COMPRA' as const,
      fecha: iso(compra.date),
      titulo: `Compra #${compra.id}`,
      detalle: items(compra.items?.length ?? 0),
      sucursal: compra.branch?.name ?? SIN_SUCURSAL,
      autor: null,
      monto: numero(compra.totalAmount),
    })),
    ...movimientosDeCaja.map((movimiento) => {
      const ingreso = movimiento.type === 'INGRESO';
      const monto = numero(movimiento.amount);
      return {
        clave: `caja-${movimiento.id}`,
        origen: 'CAJA' as const,
        fecha: iso(movimiento.date),
        titulo: `${ingreso ? 'Ingreso' : 'Egreso'}: ${movimiento.description?.trim() || 'sin detalle'}`,
        detalle: MEDIOS[movimiento.method ?? ''] ?? 'Movimiento de caja',
        sucursal:
          movimiento.branch?.name ??
          nombresDeSucursal[movimiento.branchId] ??
          SIN_SUCURSAL,
        autor: movimiento.performedBy ?? null,
        monto: ingreso ? monto : -monto,
      };
    }),
    ...movimientosDeStock.map((movimiento) => {
      const etiqueta = MOVIMIENTOS[movimiento.movementType] ?? 'Movimiento';
      return {
        clave: `stock-${movimiento.id}`,
        origen: 'STOCK' as const,
        fecha: iso(movimiento.createdAt),
        titulo: movimiento.product?.name ?? 'Producto eliminado',
        detalle: `${etiqueta} · ${unidades(movimiento.quantity)}`,
        sucursal: movimiento.branch?.name ?? SIN_SUCURSAL,
        autor: movimiento.performedBy ?? null,
        monto: null,
      };
    }),
  ];

  // El ISO ordena bien como texto: lo más nuevo primero.
  return registros.sort((a, b) => b.fecha.localeCompare(a.fecha));
};

export interface FiltrosDeAuditoria {
  origen: FiltroDeOrigen;
  busqueda: string;
  /** «YYYY-MM-DD» del `<input type="date">`; vacío = sin límite. */
  desde: string;
  hasta: string;
}

/** «YYYY-MM-DD» en hora local: el rango son días del calendario, no instantes. */
export const claveDeDia = (fecha: Date) =>
  [
    fecha.getFullYear(),
    String(fecha.getMonth() + 1).padStart(2, '0'),
    String(fecha.getDate()).padStart(2, '0'),
  ].join('-');

export const filtrarRegistros = (
  registros: RegistroDeAuditoria[],
  { origen, busqueda, desde, hasta }: FiltrosDeAuditoria
): RegistroDeAuditoria[] => {
  const termino = busqueda.trim().toLowerCase();

  return registros.filter((registro) => {
    if (origen !== 'TODO' && registro.origen !== origen) return false;

    // Se compara contra la fecha de cada registro, no contra la de la consulta:
    // las ventas y las compras filtran `endDate` a las 00:00 y perderían el día.
    const dia = claveDeDia(new Date(registro.fecha));
    if (desde && dia < desde) return false;
    if (hasta && dia > hasta) return false;

    if (!termino) return true;

    // El autor y la sucursal también se buscan: es la pregunta de una auditoría.
    return [registro.titulo, registro.detalle, registro.sucursal, registro.autor ?? '']
      .join(' ')
      .toLowerCase()
      .includes(termino);
  });
};
