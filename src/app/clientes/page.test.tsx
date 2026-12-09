/**
 * La página de clientes conserva el listado y el estado vacío, ahora dentro de la
 * cáscara del kit (T3): el `h1` aparece en la barra cacao del celular y en el
 * encabezado de escritorio, así que hay dos títulos con el mismo nombre, igual
 * que en `/reportes`.
 *
 * No se prueba CSS ni responsive: solo que los datos cargados se vean y que la
 * página no se rompa sin datos.
 */
import { render, screen } from '@testing-library/react';
import type { Customer } from '@prisma/client';
import ClientesPage from './page';

const mockGetCustomers = jest.fn();

jest.mock('../actions/customer', () => ({
  getCustomers: (...args: unknown[]) => mockGetCustomers(...args),
  getCustomerById: jest.fn(),
  createCustomer: jest.fn(),
  registerPayment: jest.fn(),
  getCustomerHistory: jest.fn(),
}));

// La cáscara cierra sesión con la acción y navega con el router.
jest.mock('@/actions/auth', () => ({ logout: jest.fn() }));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
}));

// El aviso del alta usa SweetAlert; no se abre en estos casos.
jest.mock('sweetalert2', () => ({ fire: jest.fn() }));

const ana = {
  id: 1,
  name: 'Ana',
  surname: 'Pérez',
  totalBalance: 0,
} as unknown as Customer;

beforeEach(() => {
  jest.clearAllMocks();
});

describe('ClientesPage', () => {
  it('muestra el título y los clientes cargados', async () => {
    mockGetCustomers.mockResolvedValue({ success: true, data: [ana] });

    render(await ClientesPage());

    // Uno es el `h1` de la barra cacao y el otro el del encabezado de escritorio.
    expect(screen.getAllByRole('heading', { level: 1, name: 'Clientes' })).toHaveLength(2);
    expect(screen.getByText('Ana Pérez')).toBeInTheDocument();
  });

  it('no se rompe cuando no hay clientes', async () => {
    mockGetCustomers.mockResolvedValue({ success: true, data: [] });

    render(await ClientesPage());

    expect(
      screen.getByText('No hay clientes aún. Toca + para agregar uno.')
    ).toBeInTheDocument();
  });

  it('el resumen de la cáscara son datos reales de la página', async () => {
    mockGetCustomers.mockResolvedValue({
      success: true,
      data: [ana, { ...ana, id: 2, name: 'Beto', totalBalance: 1500 }],
    });

    render(await ClientesPage());

    // 2 clientes · 1 con deuda · $ 1.500
    expect(screen.getAllByText(/2 clientes · 1 con deuda · \$ 1\.500/).length).toBeGreaterThan(0);
  });
});
