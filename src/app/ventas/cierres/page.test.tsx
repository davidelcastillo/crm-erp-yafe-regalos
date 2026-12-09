/**
 * @jest-environment jsdom
 *
 * /ventas/cierres (S15): una página principal lista los cierres anteriores
 * agrupados por sucursal, cada corte abre su detalle por medio de pago y el
 * botón de cierre nuevo abre el modal de siempre.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import CierresDeCajaPage from './page';

const mockGetCashCloses = jest.fn();
const mockGetBranchOptions = jest.fn();

jest.mock('@/app/actions/cash', () => ({
  getCashCloses: (...args: unknown[]) => mockGetCashCloses(...args),
}));

jest.mock('@/app/actions/branch', () => ({
  getBranchOptions: (...args: unknown[]) => mockGetBranchOptions(...args),
}));

// El modal real vive en /ventas y no se toca: acá solo se comprueba que la
// página lo abra desde su acción.
jest.mock('../components/CashCloseModal', () => ({
  CashCloseModal: ({ open }: { open: boolean }) =>
    open ? <div role="dialog" aria-label="Cerrar caja" /> : null,
}));

jest.mock('@/actions/auth', () => ({ logout: jest.fn() }));

type CierreFalso = {
  id: number;
  branchId: number;
  closedAt: string;
  closedBy: string;
  cashTotal: number;
  transferTotal: number;
  mixedTotal: number;
  total: number;
  branch: { id: number; name: string };
};

/** Mediodía local del día pedido: el rótulo de la fila habla de días, no de UTC. */
const fechaLocal = (dia: number, hora: number) => new Date(2026, 11, dia, hora, 0).toISOString();

const cierre = (
  id: number,
  branch: { id: number; name: string },
  dia: number,
  importes: { efectivo: number; transferencia?: number; mixto?: number }
): CierreFalso => {
  const transferencia = importes.transferencia ?? 0;
  const mixto = importes.mixto ?? 0;

  return {
    id,
    branchId: branch.id,
    closedAt: fechaLocal(dia, 21),
    closedBy: 'vendedora@feria.test',
    cashTotal: importes.efectivo,
    transferTotal: transferencia,
    mixedTotal: mixto,
    total: importes.efectivo + transferencia + mixto,
    branch,
  };
};

const PUNTO_ROSA = { id: 2, name: 'Punto Rosa' };
const DEPOSITO = { id: 1, name: 'Depósito' };

beforeEach(() => {
  jest.clearAllMocks();
  mockGetCashCloses.mockResolvedValue({
    success: true,
    data: [
      cierre(3, PUNTO_ROSA, 8, { efectivo: 84000, transferencia: 52000 }),
      cierre(2, DEPOSITO, 7, { efectivo: 18000 }),
      cierre(1, PUNTO_ROSA, 6, { efectivo: 121800, mixto: 500 }),
    ],
  });
  mockGetBranchOptions.mockResolvedValue({
    success: true,
    data: [DEPOSITO, PUNTO_ROSA],
  });
});

describe('/ventas/cierres: los cortes por sucursal (S15)', () => {
  it('agrupa los cierres anteriores en un bloque por sucursal', async () => {
    render(<CierresDeCajaPage />);

    await screen.findByRole('heading', { name: 'Punto Rosa', level: 2 });

    // Una sucursal por bloque, en el orden en que aparece su cierre más nuevo.
    const sucursales = screen.getAllByRole('heading', { level: 2 });
    expect(sucursales.map((titulo) => titulo.textContent)).toEqual(['Punto Rosa', 'Depósito']);

    // Los dos cierres de Punto Rosa quedan juntos; Depósito no se mezcla.
    const grupoRosa = screen.getByRole('region', { name: 'Punto Rosa' });
    expect(within(grupoRosa).getAllByRole('listitem')).toHaveLength(2);

    const grupoDeposito = screen.getByRole('region', { name: 'Depósito' });
    expect(within(grupoDeposito).getAllByRole('listitem')).toHaveLength(1);
  });

  it('el resumen de la cáscara cuenta los cierres cargados', async () => {
    render(<CierresDeCajaPage />);

    // Mismo texto en la barra cacao del celular y en el encabezado de escritorio.
    await waitFor(() =>
      expect(screen.getAllByText('3 cierres registrados').length).toBeGreaterThan(0)
    );
  });
});

describe('/ventas/cierres: el detalle de cada corte (S15)', () => {
  it('abre el detalle por medio de pago y cierra el anterior al abrir otro', async () => {
    render(<CierresDeCajaPage />);

    const grupoRosa = await screen.findByRole('region', { name: 'Punto Rosa' });
    const filas = within(grupoRosa).getAllByRole('button', { expanded: false });
    expect(filas).toHaveLength(2);

    // Cerrado: el detalle no está en el documento.
    expect(screen.queryByRole('region', { name: 'Detalle del cierre' })).toBeNull();

    fireEvent.click(filas[0]);

    const detalle = screen.getByRole('region', { name: 'Detalle del cierre' });
    expect(within(detalle).getByText('Efectivo')).toBeInTheDocument();
    expect(within(detalle).getByText('$ 84.000')).toBeInTheDocument();
    expect(within(detalle).getByText('Transferencia')).toBeInTheDocument();
    // Un medio en 0 no se lista: no hay nada que verificar.
    expect(within(detalle).queryByText('Mixto')).toBeNull();
    expect(within(detalle).getByText('Total del corte')).toBeInTheDocument();

    // Un solo detalle abierto por vez: al abrir el cierre de la otra sucursal
    // se cierra el anterior.
    const grupoDeposito = screen.getByRole('region', { name: 'Depósito' });
    fireEvent.click(within(grupoDeposito).getByRole('button', { expanded: false }));

    const detalles = screen.getAllByRole('region', { name: 'Detalle del cierre' });
    expect(detalles).toHaveLength(1);
    expect(within(detalles[0]).getAllByText('$ 18.000')).toHaveLength(2);
  });
});

describe('/ventas/cierres: cierre nuevo (S15)', () => {
  it('el botón de cierre nuevo abre el modal de cierre', async () => {
    render(<CierresDeCajaPage />);

    await screen.findByRole('heading', { name: 'Punto Rosa', level: 2 });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getAllByRole('button', { name: /Nuevo cierre/ })[0]);

    expect(screen.getByRole('dialog', { name: 'Cerrar caja' })).toBeInTheDocument();
  });
});

describe('/ventas/cierres: casos que protegen el contrato', () => {
  it('al elegir una sucursal pide los cierres de esa sucursal', async () => {
    render(<CierresDeCajaPage />);

    await screen.findByRole('heading', { name: 'Punto Rosa', level: 2 });
    expect(mockGetCashCloses).toHaveBeenCalledWith({ branchId: undefined });

    // El filtro de sucursal del panel: abre su lista y elige una.
    fireEvent.click(await screen.findByRole('button', { name: /Todas las sucursales/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Punto Rosa' }));

    await waitFor(() => expect(mockGetCashCloses).toHaveBeenLastCalledWith({ branchId: 2 }));
  });

  it('sin cierres guardados muestra el vacío, no una lista rota', async () => {
    mockGetCashCloses.mockResolvedValue({ success: true, data: [] });

    render(<CierresDeCajaPage />);

    expect(await screen.findByText('No hay cierres registrados')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });
});
