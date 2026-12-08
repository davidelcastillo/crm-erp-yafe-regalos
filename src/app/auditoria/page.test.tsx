/**
 * @jest-environment jsdom
 *
 * /auditoria (S16): unifica en solo lectura lo que ya está registrado —ventas,
 * compras, movimientos de caja y movimientos de stock— y se filtra por tipo,
 * sucursal y rango de fechas, más un buscador.
 */
import { render, screen, fireEvent, within } from '@testing-library/react';
import AuditoriaPage from './page';

const mockGetSales = jest.fn();
const mockGetPurchases = jest.fn();
const mockGetCashMovements = jest.fn();
const mockGetBranchMovements = jest.fn();
const mockGetBranchOptions = jest.fn();

jest.mock('@/app/actions/sale', () => ({
  getSales: (...args: unknown[]) => mockGetSales(...args),
}));
jest.mock('@/app/actions/purchase', () => ({
  getPurchases: (...args: unknown[]) => mockGetPurchases(...args),
}));
jest.mock('@/app/actions/cash', () => ({
  getCashMovements: (...args: unknown[]) => mockGetCashMovements(...args),
}));
jest.mock('@/app/actions/inventory', () => ({
  getBranchMovements: (...args: unknown[]) => mockGetBranchMovements(...args),
}));
jest.mock('@/app/actions/branch', () => ({
  getBranchOptions: (...args: unknown[]) => mockGetBranchOptions(...args),
}));

jest.mock('@/actions/auth', () => ({ logout: jest.fn() }));

/** El resumen real de la cáscara vive en la barra cacao (R6). */
const resumenDeLaCascara = () =>
  within(screen.getByRole('banner')).getByText(/^\d+ registros?$/);

const DEPOSITO = { id: 1, name: 'Depósito' };
const PUNTO_ROSA = { id: 2, name: 'Punto Rosa' };

/** Fecha local del día pedido: el agrupador compara días locales, no UTC. */
const fechaLocal = (dia: number, hora: number, minuto: number) =>
  new Date(2026, 11, dia, hora, minuto).toISOString();

const venta = {
  id: 1,
  date: fechaLocal(8, 11, 0),
  totalAmount: '17500',
  paymentMethod: 'EFECTIVO',
  branchId: PUNTO_ROSA.id,
  branch: PUNTO_ROSA,
  items: [{ quantity: 2 }],
};

const compra = {
  id: 5,
  date: fechaLocal(8, 10, 0),
  totalAmount: '4000',
  branchId: PUNTO_ROSA.id,
  branch: PUNTO_ROSA,
  items: [{ quantity: 3 }],
};

const movimientoDeCaja = {
  id: 9,
  date: fechaLocal(8, 11, 15),
  type: 'EGRESO',
  method: 'EFECTIVO',
  amount: '3500',
  description: 'compra de bolsas kraft',
  performedBy: 'Nadia',
  branchId: PUNTO_ROSA.id,
};

const movimientoDeStock = {
  id: 3,
  createdAt: fechaLocal(8, 11, 40),
  movementType: 'ENTRY',
  quantity: 12,
  reference: null,
  performedBy: 'Nadia',
  branchId: DEPOSITO.id,
  branch: DEPOSITO,
  product: { id: 7, name: 'Llavero frutilla' },
};

beforeEach(() => {
  jest.clearAllMocks();
  mockGetSales.mockResolvedValue({ success: true, data: { items: [venta], total: 1 } });
  mockGetPurchases.mockResolvedValue({ success: true, data: [compra] });
  mockGetCashMovements.mockResolvedValue({
    success: true,
    data: { items: [movimientoDeCaja], totals: { ingresos: 0, egresos: 3500, balance: -3500 } },
  });
  mockGetBranchMovements.mockResolvedValue({ success: true, data: [movimientoDeStock] });
  mockGetBranchOptions.mockResolvedValue({ success: true, data: [DEPOSITO, PUNTO_ROSA] });
});

describe('/auditoria: lo ya registrado, en solo lectura (S16)', () => {
  it('lista los cuatro orígenes con su resumen de datos reales', async () => {
    render(<AuditoriaPage />);

    await screen.findByText(/Venta #1/);
    expect(screen.getByText(/Compra #5/)).toBeInTheDocument();
    expect(screen.getByText(/Egreso: compra de bolsas kraft/)).toBeInTheDocument();
    expect(screen.getByText(/Llavero frutilla/)).toBeInTheDocument();
    expect(resumenDeLaCascara()).toHaveTextContent('4 registros');
  });

  it('filtra por tipo de registro', async () => {
    render(<AuditoriaPage />);

    await screen.findByText(/Venta #1/);
    fireEvent.click(screen.getByRole('button', { name: 'Caja' }));

    expect(screen.getByText(/Egreso: compra de bolsas kraft/)).toBeInTheDocument();
    expect(screen.queryByText(/Venta #1/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Compra #5/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Llavero frutilla/)).not.toBeInTheDocument();
    expect(resumenDeLaCascara()).toHaveTextContent('1 registro');
  });

  it('busca en el detalle, la sucursal y el autor', async () => {
    render(<AuditoriaPage />);

    await screen.findByText(/Venta #1/);
    fireEvent.change(screen.getByLabelText('Buscar en la auditoría'), {
      target: { value: 'llavero' },
    });

    expect(screen.getByText(/Llavero frutilla/)).toBeInTheDocument();
    expect(screen.queryByText(/Venta #1/)).not.toBeInTheDocument();
  });

  it('filtra por rango de fechas sin depender de la consulta', async () => {
    mockGetBranchMovements.mockResolvedValue({
      success: true,
      data: [
        movimientoDeStock,
        { ...movimientoDeStock, id: 4, createdAt: fechaLocal(7, 9, 0), product: { id: 8, name: 'Taza cacao' } },
      ],
    });

    render(<AuditoriaPage />);

    await screen.findByText(/Taza cacao/);
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '2026-12-08' } });

    expect(screen.queryByText(/Taza cacao/)).not.toBeInTheDocument();
    expect(screen.getByText(/Llavero frutilla/)).toBeInTheDocument();
  });

  it('distingue la plata que entra de la que sale', async () => {
    render(<AuditoriaPage />);

    await screen.findByText(/Venta #1/);
    expect(screen.getByText('+$ 17.500')).toBeInTheDocument();
    expect(screen.getByText('−$ 3.500')).toBeInTheDocument();
  });

  it('avisa cuando ningún registro coincide con la búsqueda', async () => {
    render(<AuditoriaPage />);

    await screen.findByText(/Venta #1/);
    fireEvent.change(screen.getByLabelText('Buscar en la auditoría'), {
      target: { value: 'no-existe' },
    });

    expect(screen.getByText('Ningún registro coincide con la búsqueda')).toBeInTheDocument();
  });

  it('muestra la lista vacía cuando no hay nada registrado', async () => {
    mockGetSales.mockResolvedValue({ success: true, data: { items: [], total: 0 } });
    mockGetPurchases.mockResolvedValue({ success: true, data: [] });
    mockGetCashMovements.mockResolvedValue({
      success: true,
      data: { items: [], totals: { ingresos: 0, egresos: 0, balance: 0 } },
    });
    mockGetBranchMovements.mockResolvedValue({ success: true, data: [] });

    render(<AuditoriaPage />);

    expect(await screen.findByText('No hay registros para estos filtros')).toBeInTheDocument();
    expect(resumenDeLaCascara()).toHaveTextContent('0 registros');
  });
});
