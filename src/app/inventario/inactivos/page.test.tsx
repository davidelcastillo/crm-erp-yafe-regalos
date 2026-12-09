/**
 * RTL test for la página de productos inactivos.
 *
 * El buscador no debe volver a pedir la lista al servidor en cada tecla: la lista
 * se carga una sola vez y el filtro se aplica localmente mientras el usuario escribe.
 *
 * T7 de `odd/tasks/polish-cascara-cacao.md`: la página monta la cáscara cacao
 * (`AppShell`) con la disposición del kit v2, así que la navegación ya no se
 * duplica adentro de la hoja de vidrio.
 */
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import InactivosPage from './page';

const mockGetInactiveProducts = jest.fn();
const mockReactivateProduct = jest.fn();

jest.mock('@/app/actions/product', () => ({
  getInactiveProducts: (...args: unknown[]) => mockGetInactiveProducts(...args),
  reactivateProduct: (...args: unknown[]) => mockReactivateProduct(...args),
}));

jest.mock('sweetalert2', () => ({ fire: jest.fn() }));

// La cáscara importa el cierre de sesión real, que toca Prisma: no se ejecuta acá.
jest.mock('@/actions/auth', () => ({ logout: jest.fn() }));

const productos = [
  { id: 1, name: 'Producto Alfa', code: 'P-1', price: 100, category: null },
  { id: 2, name: 'Producto Beta', code: 'P-2', price: 200, category: null },
];

beforeEach(() => {
  jest.clearAllMocks();
  mockGetInactiveProducts.mockResolvedValue({ success: true, data: productos });
});

/** El panel blanco del kit: abre con la fila de filtros y sigue con la lista. */
const panel = () => document.querySelector('[data-inactivos-panel]') as HTMLElement;

describe('InactivosPage', () => {
  it('carga la lista una sola vez y filtra localmente al escribir', async () => {
    render(<InactivosPage />);

    expect(await screen.findByText('Producto Alfa')).toBeInTheDocument();
    expect(screen.getByText('Producto Beta')).toBeInTheDocument();
    expect(mockGetInactiveProducts).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText(/buscar producto/i), { target: { value: 'beta' } });

    await waitFor(() => expect(screen.queryByText('Producto Alfa')).not.toBeInTheDocument());
    expect(screen.getByText('Producto Beta')).toBeInTheDocument();
    // Escribir no vuelve a golpear el servidor.
    expect(mockGetInactiveProducts).toHaveBeenCalledTimes(1);
  });

  it('mientras carga muestra la ruedita compartida en lugar de la lista', async () => {
    // Promesa que nunca resuelve: deja la página en el estado de carga.
    mockGetInactiveProducts.mockReturnValue(new Promise(() => {}));

    render(<InactivosPage />);

    // La ruedita compartida anuncia el estado (role=status) con su etiqueta.
    expect(screen.getByRole('status')).toHaveAccessibleName(/cargando inactivos/i);
    expect(screen.queryByText('Producto Alfa')).not.toBeInTheDocument();
  });

  // T7: la ruta dejó de estar fuera de la cáscara, así que el regreso a
  // Inventario ya lo da el sidebar (y el ☰ en el celular). No se duplica debajo.
  it('el menú ☰ del celular lleva a Inventario sin repetir un «Volver»', async () => {
    render(<InactivosPage />);
    await screen.findByText('Producto Alfa');

    fireEvent.click(screen.getByRole('button', { name: /abrir menú/i }));

    const menu = screen.getByRole('dialog', { name: /menú de productos inactivos/i });
    expect(within(menu).getByRole('link', { name: 'Inventario' })).toHaveAttribute(
      'href',
      '/inventario'
    );
    expect(within(menu).queryByRole('link', { name: /volver/i })).not.toBeInTheDocument();
  });

  // Prueba visual del usuario (S18, U3): «pongamos un boton de volver a inventario
  // en /inactivos y que no este oculto en la hamburgesa ese boton par voler».
  // El botón sigue a la vista; cambia su ropa: píldora secundaria del kit
  // (DESIGN «Button»: volver es secundario) en vez de la hoja de vidrio.
  it('ofrece el regreso a la vista arriba del panel, sin abrir el menú ☰', async () => {
    render(<InactivosPage />);
    await screen.findByText('Producto Alfa');

    const volver = screen.getByRole('link', { name: 'Volver a inventario' });

    expect(volver).toHaveAttribute('href', '/inventario');
    // Mismo piso táctil de 44 px y el borde de cacao del botón secundario.
    expect(volver).toHaveClass('min-h-[44px]', 'inline-flex', 'items-center', 'border-2');
    // Vive en el encabezado, fuera del panel de la lista y de cualquier overlay.
    expect(volver.closest('[data-inactivos-panel]')).toBeNull();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  // S4: por defecto se ordena por código y se puede pasar a última modificación.
  it('ordena por código por defecto y permite cambiar a última modificación', async () => {
    mockGetInactiveProducts.mockResolvedValue({
      success: true,
      data: [
        { id: 3, name: 'Producto Alfa', code: 'BBB888', price: 10, category: null, updatedAt: '2026-01-03T00:00:00.000Z' },
        { id: 2, name: 'Producto Zeta', code: 'AAA099', price: 20, category: null, updatedAt: '2026-01-02T00:00:00.000Z' },
        { id: 1, name: 'Producto Mmm', code: 'AAA001', price: 30, category: null, updatedAt: '2026-01-01T00:00:00.000Z' },
      ],
    });

    render(<InactivosPage />);
    await screen.findByText('Producto Alfa');

    const nombres = () =>
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);

    expect(nombres()).toEqual(['Producto Mmm', 'Producto Zeta', 'Producto Alfa']);

    fireEvent.click(screen.getByRole('button', { name: 'Última modificación' }));

    expect(nombres()).toEqual(['Producto Alfa', 'Producto Zeta', 'Producto Mmm']);
  });

  it('filtra también por código', async () => {
    render(<InactivosPage />);
    await screen.findByText('Producto Alfa');

    fireEvent.change(screen.getByLabelText(/buscar producto/i), { target: { value: 'P-2' } });

    await waitFor(() => expect(screen.queryByText('Producto Alfa')).not.toBeInTheDocument());
    expect(screen.getByText('Producto Beta')).toBeInTheDocument();
  });
});

describe('InactivosPage — cáscara del kit (T7)', () => {
  it('la carga ya dibuja la cáscara real, con Inventario como sección activa', () => {
    // Promesa que nunca resuelve: el estado de carga es el que se mira.
    mockGetInactiveProducts.mockReturnValue(new Promise(() => {}));

    render(<InactivosPage />);

    // El sidebar y el header cacao están desde el primer frame (R4).
    const sidebar = screen.getByRole('navigation', { name: 'Secciones' });
    expect(within(sidebar).getByRole('link', { name: 'Inventario' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    // El resumen de la cáscara no inventa recuentos mientras se pide (R6).
    expect(screen.getByText('Cargando…')).toBeInTheDocument();
    // Y nada de vidrio ni degradé dentro de una página con la cáscara (R2).
    expect(document.querySelector('.glass, .glass-strong, .brand-gradient')).toBeNull();
  });

  it('el panel abre con la fila de orden y sigue con las tarjetas de borde', async () => {
    render(<InactivosPage />);
    await screen.findByText('Producto Alfa');

    const hoja = panel();
    expect(hoja).not.toBeNull();
    expect(hoja.querySelector('[role="group"][aria-label="Ordenar por"]')).not.toBeNull();

    // Borde de 1 px y ningún sombreado: borde o sombra, nunca las dos (R3).
    const tarjeta = screen.getByText('Producto Alfa').closest('li') as HTMLElement;
    expect(tarjeta).toHaveClass('border', 'border-hairline');
    expect(tarjeta.className).not.toMatch(/shadow|glass/);
  });

  it('muestra el precio con el formato de miles del sistema (S18)', async () => {
    mockGetInactiveProducts.mockResolvedValue({
      success: true,
      data: [{ id: 9, name: 'Producto Caro', code: 'P-9', price: 17500, category: null }],
    });

    render(<InactivosPage />);

    expect(await screen.findByText('$ 17.500')).toBeInTheDocument();
  });
});

describe('InactivosPage — buscador del kit (R1)', () => {
  it('el buscador es la píldora del encabezado, fuera del panel de la lista', async () => {
    render(<InactivosPage />);

    const buscador = await screen.findByLabelText(/buscar producto/i);
    // Píldora del kit: el redondeo completo y el borde de control la identifican.
    const pildora = buscador.closest('div') as HTMLElement;
    expect(pildora).toHaveClass('rounded-full');
    // Y no vive adentro del panel blanco, junto a la lista.
    expect(buscador.closest('[data-inactivos-panel]')).toBeNull();
    expect(buscador.closest('.glass-strong')).toBeNull();
  });
});
