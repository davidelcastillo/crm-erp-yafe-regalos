/**
 * @jest-environment jsdom
 *
 * /inventario/movimientos (S12): los movimientos se listan separados por fecha
 * y por sucursal, el buscador encuentra por código y el botón de transferir
 * abre el modal de nuevo movimiento que ya existe (no se reescribe).
 */
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import MovimientosDeStockPage from './page';

const mockGetBranchMovements = jest.fn();
const mockGetProducts = jest.fn();
const mockGetBranchOptions = jest.fn();

jest.mock('@/app/actions/inventory', () => ({
  getBranchMovements: (...args: unknown[]) => mockGetBranchMovements(...args),
}));

jest.mock('@/app/actions/product', () => ({
  getProducts: (...args: unknown[]) => mockGetProducts(...args),
}));

jest.mock('@/app/actions/branch', () => ({
  getBranchOptions: (...args: unknown[]) => mockGetBranchOptions(...args),
}));

// Los modales reales viven en /inventario y no se tocan (S12, S24): acá se
// comprueba que se abran desde su acción y que confirmar recargue la lista.
jest.mock('../components/MoveStockModal', () => ({
  MoveStockModal: ({ open }: { open: boolean }) =>
    open ? <div role="dialog" aria-label="Nuevo movimiento de stock" /> : null,
}));

// La entrada/salida es el modal tal cual está en /inventario: el doble expone su
// `onConfirm` para comprobar que la lista se recarga después de confirmar.
jest.mock('../components/StockAdjustmentModal', () => ({
  StockAdjustmentModal: ({ open, onConfirm }: { open: boolean; onConfirm: () => void }) =>
    open ? (
      <div role="dialog" aria-label="Entrada / salida">
        <button type="button" onClick={onConfirm}>
          Confirmar ajuste
        </button>
      </div>
    ) : null,
}));

jest.mock('@/actions/auth', () => ({ logout: jest.fn() }));

type MovimientoFalso = {
  id: number;
  productId: number;
  branchId: number;
  movementType: string;
  quantity: number;
  reference: string | null;
  createdAt: string;
  performedBy: string;
  talle: null;
  variante: null;
  branch: { id: number; name: string } | null;
  product: { id: number; name: string } | null;
};

/** Fecha local del día pedido: el agrupador compara días locales, no UTC. */
const fechaLocal = (dia: number, hora: number, minuto: number) =>
  new Date(2026, 11, dia, hora, minuto).toISOString();

const movimiento = (
  id: number,
  dia: number,
  hora: number,
  minuto: number,
  movementType: string,
  quantity: number,
  branch: { id: number; name: string },
  product: { id: number; name: string }
): MovimientoFalso => ({
  id,
  productId: product.id,
  branchId: branch.id,
  movementType,
  quantity,
  reference: null,
  createdAt: fechaLocal(dia, hora, minuto),
  performedBy: 'test@feria.test',
  talle: null,
  variante: null,
  branch,
  product,
});

const DEPOSITO = { id: 1, name: 'Depósito' };
const PUNTO_ROSA = { id: 2, name: 'Punto Rosa' };
const LLAVERO = { id: 1, name: 'Llavero frutilla' };
const ANIME = { id: 2, name: 'Llavero anime' };
const CARDIGAN = { id: 3, name: 'Cardigan coquette' };

beforeEach(() => {
  jest.clearAllMocks();
  mockGetBranchMovements.mockResolvedValue({
    success: true,
    data: [
      movimiento(1, 8, 11, 40, 'ENTRY', 12, DEPOSITO, LLAVERO),
      movimiento(2, 8, 10, 52, 'EXIT', 1, PUNTO_ROSA, ANIME),
      movimiento(3, 7, 19, 5, 'TRANSFER_OUT', 5, DEPOSITO, CARDIGAN),
    ],
  });
  mockGetProducts.mockResolvedValue({
    success: true,
    data: [
      { id: 1, code: 'CO-0088' },
      { id: 2, code: 'CO-0090' },
      { id: 3, code: 'PR-0377' },
    ],
  });
  mockGetBranchOptions.mockResolvedValue({
    success: true,
    data: [DEPOSITO, PUNTO_ROSA],
  });
});

describe('/inventario/movimientos: separación por fecha y por sucursal (S12)', () => {
  it('agrupa los movimientos en un bloque por día y, adentro, uno por sucursal', async () => {
    render(<MovimientosDeStockPage />);

    await screen.findByText('Llavero frutilla');

    // Un encabezado de día por fecha, del más nuevo al más viejo.
    const dias = screen.getAllByRole('heading', { level: 2 });
    expect(dias).toHaveLength(2);
    expect(dias[0]).toHaveTextContent(/8 de diciembre/);
    expect(dias[1]).toHaveTextContent(/7 de diciembre/);

    // Dentro del día, cada sucursal tiene su propia lista: los dos movimientos
    // del 8 no quedan mezclados.
    const dia8 = screen.getByRole('region', { name: /8 de diciembre/ });
    const listas = within(dia8).getAllByRole('list');
    expect(listas).toHaveLength(2);
    expect(within(listas[0]).getByText('Llavero frutilla')).toBeInTheDocument();
    expect(within(listas[1]).getByText('Llavero anime')).toBeInTheDocument();
    expect(within(listas[0]).queryByText('Llavero anime')).toBeNull();

    // El código del producto sale en la fila, con el formato del sistema.
    expect(within(listas[0]).getByText('CO-0088')).toBeInTheDocument();
  });

  it('el resumen de la cáscara cuenta los movimientos cargados', async () => {
    render(<MovimientosDeStockPage />);

    // Mismo texto en la barra cacao del celular y en el encabezado de escritorio.
    await waitFor(() => expect(screen.getAllByText('3 movimientos').length).toBeGreaterThan(0));
  });
});

describe('/inventario/movimientos: buscador de código (S12)', () => {
  it('filtra por código y deja el día y la sucursal de lo que coincide', async () => {
    render(<MovimientosDeStockPage />);

    await screen.findByText('Llavero frutilla');

    fireEvent.change(screen.getByLabelText('Buscar por código o producto'), {
      target: { value: 'co-0090' },
    });

    expect(screen.getByText('Llavero anime')).toBeInTheDocument();
    expect(screen.queryByText('Llavero frutilla')).toBeNull();
    // El día que quedó sin coincidencias no se dibuja.
    expect(screen.queryByText('Cardigan coquette')).toBeNull();
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);
  });
});

describe('/inventario/movimientos: transferir (S12)', () => {
  it('el botón de transferir abre el modal de nuevo movimiento', async () => {
    render(<MovimientosDeStockPage />);

    await screen.findByText('Llavero frutilla');
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Transferir entre sucursales' }));

    expect(screen.getByRole('dialog', { name: 'Nuevo movimiento de stock' })).toBeInTheDocument();
  });
});

describe('/inventario/movimientos: entrada y salida de stock (S24)', () => {
  it('abre la entrada/salida y, al confirmar, la lista se recarga', async () => {
    render(<MovimientosDeStockPage />);

    await screen.findByText('Llavero frutilla');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mockGetBranchMovements).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Entrada / salida de stock' }));

    expect(screen.getByRole('dialog', { name: 'Entrada / salida' })).toBeInTheDocument();

    // Confirmar el ajuste pide los movimientos de nuevo, igual que transferir.
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar ajuste' }));

    await waitFor(() => expect(mockGetBranchMovements).toHaveBeenCalledTimes(2));
  });
});

describe('/inventario/movimientos: casos que protegen el contrato', () => {
  it('la banda de celular lleva las dos acciones y el encabezado no se duplica ahí', async () => {
    render(<MovimientosDeStockPage />);

    await screen.findByText('Llavero frutilla');

    // Las dos tarjetas de la banda, en dos columnas iguales: ningún hueco al
    // costado y ninguna tarjeta de ancho fijo tirada a la izquierda.
    const banda = screen.getByRole('group', { name: 'Acciones de la página' });
    const tarjetas = within(banda).getAllByRole('button');
    expect(tarjetas).toHaveLength(2);
    expect(tarjetas[0].parentElement).toHaveClass('grid-cols-2');

    // Los dos botones del encabezado siguen `hidden ... md:inline-flex` (T24):
    // si pierden el `hidden`, en celular quedan cuatro acciones.
    for (const nombre of ['Transferir entre sucursales', 'Entrada / salida de stock']) {
      expect(screen.getByRole('button', { name: nombre })).toHaveClass('hidden', 'md:inline-flex');
    }
  });
  it('el ajuste muestra el signo de su cantidad, no uno fijo por el tipo', async () => {
    mockGetBranchMovements.mockResolvedValue({
      success: true,
      data: [movimiento(9, 8, 9, 20, 'ADJUSTMENT', -3, DEPOSITO, LLAVERO)],
    });

    render(<MovimientosDeStockPage />);

    await screen.findByText('Llavero frutilla');
    expect(screen.getByText('−3')).toBeInTheDocument();
    expect(screen.getByText('Ajuste')).toBeInTheDocument();
  });

  it('al elegir una sucursal pide los movimientos de esa sucursal', async () => {
    render(<MovimientosDeStockPage />);

    await screen.findByText('Llavero frutilla');
    expect(mockGetBranchMovements).toHaveBeenCalledWith({ branchId: undefined });

    // El filtro de sucursal del panel: abre su lista y elige una.
    fireEvent.click(await screen.findByRole('button', { name: /Todas las sucursales/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Punto Rosa' }));

    await waitFor(() => expect(mockGetBranchMovements).toHaveBeenLastCalledWith({ branchId: 2 }));
  });
});
