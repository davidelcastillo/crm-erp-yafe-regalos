/**
 * La página de compras tiene que ofrecer TODOS los productos activos al cargar
 * una compra, no solo los que ya tienen fila de inventario en la sucursal que se
 * usa para filtrar el listado (bug 2 del usuario: «para compras si listar todos
 * los productos (excepto de los que estan desactivados)»).
 */
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { ICONO_DE_RUTA } from '@/components/ui/navIcons';
import ComprasPage from './page';

const mockGetProducts = jest.fn();
const mockGetPurchases = jest.fn();

jest.mock('../actions/product', () => ({
  getProducts: (...args: unknown[]) => mockGetProducts(...args),
}));

jest.mock('../actions/purchase', () => ({
  getPurchases: (...args: unknown[]) => mockGetPurchases(...args),
}));

jest.mock('./components/PurchasesList', () => ({ PurchasesList: () => null }));
jest.mock('./components/AddPurchaseButton', () => ({ AddPurchaseButton: () => null }));
jest.mock('@/lib/hooks/useReloadKey', () => ({ useReloadKey: () => [0, jest.fn()] }));

// El encabezado compartido cierra sesión con la acción y navega con el router.
jest.mock('@/actions/auth', () => ({ logout: jest.fn() }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
}));

jest.mock('@/components/ui/BranchSelector', () => ({
  BranchSelector: ({
    label,
    onChange,
  }: {
    label: string;
    onChange: (id: number | null) => void;
  }) => (
    <select
      aria-label={label}
      onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
    >
      <option value="">Todas</option>
      <option value="1">Principal</option>
    </select>
  ),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockGetProducts.mockResolvedValue({ success: true, data: [] });
  mockGetPurchases.mockResolvedValue({ success: true, data: [] });
});

describe('ComprasPage', () => {
  it('carga todos los productos activos, sin filtrarlos por la sucursal elegida', async () => {
    render(<ComprasPage />);

    await waitFor(() => expect(mockGetProducts).toHaveBeenCalledWith());

    // El filtro de sucursal es para el listado de compras, no para los productos.
    fireEvent.change(await screen.findByLabelText('Filtrar por sucursal'), {
      target: { value: '1' },
    });

    await waitFor(() => expect(mockGetProducts).toHaveBeenLastCalledWith());
    expect(mockGetPurchases).toHaveBeenLastCalledWith({ branchId: 1 });
  });
});

describe("Compras: forma de la carga y degradé decorativo (S2/S10)", () => {
  it("mientras carga muestra la píldora del encabezado y los esqueletos de la lista", () => {
    mockGetProducts.mockReturnValue(new Promise(() => {}));
    mockGetPurchases.mockReturnValue(new Promise(() => {}));

    const { container } = render(<ComprasPage />);

    expect(screen.getByText("Cargando compras...")).toBeInTheDocument();
    const clases = Array.from(
      container.querySelectorAll("[aria-hidden='true'] .animate-pulse")
    ).map((bloque) => bloque.className);
    expect(clases.some((clase) => clase.includes("h-[60px]"))).toBe(true);
    expect(clases.length).toBeGreaterThanOrEqual(4);

    mockGetProducts.mockReset();
    mockGetPurchases.mockReset();
  });
});

describe('Compras: cáscara cacao compartida (S5, S3)', () => {
  it('mientras carga ya está el sidebar de la cáscara con Compras activa', () => {
    mockGetProducts.mockReturnValue(new Promise(() => {}));
    mockGetPurchases.mockReturnValue(new Promise(() => {}));

    render(<ComprasPage />);

    const secciones = screen.getByRole('navigation', { name: 'Secciones' });
    const enlaceCompras = within(secciones).getByRole('link', { name: /Compras/ });
    expect(enlaceCompras).toHaveAttribute('aria-current', 'page');
    // El sidebar dibuja el ícono del sistema v2, el mismo que la barra del celular.
    expect(enlaceCompras.querySelector('path')?.getAttribute('d')).toBe(
      ICONO_DE_RUTA['/compras']
    );
    // La navegación no espera a los datos: el mismo caso cubre la carga (S3).
    expect(screen.getByText('Cargando compras...')).toBeInTheDocument();

    mockGetProducts.mockReset();
    mockGetPurchases.mockReset();
  });

  it('al terminar, el resumen de la cáscara dice el recuento real de compras', async () => {
    mockGetPurchases.mockResolvedValue({
      success: true,
      data: [{ id: 1 }, { id: 2 }],
    });

    render(<ComprasPage />);

    // El resumen va en la barra cacao del celular y en el encabezado de escritorio.
    expect(await screen.findAllByText('2 compras registradas')).toHaveLength(2);
    // Y no queda el degradé de marca de la etapa anterior (S5, R2).
    expect(document.querySelector('.brand-gradient')).toBeNull();
  });
});
