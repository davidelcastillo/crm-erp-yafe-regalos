/**
 * @jest-environment jsdom
 *
 * /etiquetas (S11, T12): el dueño no podía elegir la sucursal — el desplegable
 * arrancaba en «Todas las sucursales» y la página quedaba clavada en «Elegí una
 * sucursal para empezar».
 *
 * `page.test.tsx` reemplaza `BranchSelector` por un `<select>`, así que nunca
 * mira el selector real. Acá se monta el de verdad con el `BranchProvider` de la
 * cáscara: la sucursal se elige y sus productos y cantidades aparecen.
 */
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { BranchProvider } from "@/lib/context/BranchContext";
import EtiquetasPage from "./page";

jest.mock("next/navigation", () => ({
  useRouter: jest.fn(() => ({ push: jest.fn(), refresh: jest.fn() })),
  usePathname: jest.fn(() => "/etiquetas"),
}));

jest.mock("@/app/actions/branch", () => ({
  getBranchOptions: jest.fn(),
}));

jest.mock("@/app/actions/inventory", () => ({
  getBranchProductsForExport: jest.fn(),
}));

jest.mock("@/app/actions/prenda", () => ({ getPrenda: jest.fn() }));

jest.mock("@/actions/label-print", () => ({
  detectPrendaProducts: jest.fn(),
  generateProductLabels: jest.fn(),
}));

jest.mock("@/actions/auth", () => ({ logout: jest.fn() }));

import { getBranchProductsForExport } from "@/app/actions/inventory";
import { detectPrendaProducts } from "@/actions/label-print";

const mockProductos = getBranchProductsForExport as jest.MockedFunction<
  typeof getBranchProductsForExport
>;
const mockDetectar = detectPrendaProducts as jest.MockedFunction<
  typeof detectPrendaProducts
>;

const SUCURSALES = [
  { id: 1, name: "Principal" },
  { id: 2, name: "Centro" },
];

const filas = [
  { id: 11, code: "PR-0412", name: "Remera lunares", stock: 3, price: 14000 },
  { id: 12, code: "CO-0088", name: "Llavero frutilla", stock: 24, price: 3500 },
];

const montar = () =>
  render(
    <BranchProvider initialBranches={SUCURSALES}>
      <EtiquetasPage />
    </BranchProvider>
  );

/** Abre el desplegable real del selector de sucursal. */
const abrirSucursales = async () => {
  fireEvent.click(screen.getByRole("button", { name: /Sucursal|Todas las sucursales/ }));
  return screen.findByRole("listbox");
};

beforeEach(() => {
  jest.clearAllMocks();
  mockProductos.mockResolvedValue({ success: true, data: filas });
  mockDetectar.mockResolvedValue({ success: true, data: { prendaIds: [11] } });
});

describe("Etiquetas: la sucursal se elige con el selector real (S11)", () => {
  it("no ofrece «Todas las sucursales»: la hoja sale de una sucursal concreta", async () => {
    montar();

    const lista = await abrirSucursales();

    // Sin la opción agregada, cualquier elección avanza; era el estado muerto
    // que dejaba la página en «Elegí una sucursal para empezar».
    expect(within(lista).queryByRole("option", { name: "Todas las sucursales" })).toBeNull();
    expect(within(lista).getByRole("option", { name: "Principal" })).toBeInTheDocument();
    expect(within(lista).getByRole("option", { name: "Centro" })).toBeInTheDocument();
  });

  it("elegir una sucursal concreta carga sus productos y sus cantidades", async () => {
    montar();

    const lista = await abrirSucursales();
    fireEvent.click(within(lista).getByRole("option", { name: "Principal" }));

    await waitFor(() => expect(mockProductos).toHaveBeenCalledWith({ branchId: 1 }));
    expect(await screen.findByLabelText("Seleccionar Llavero frutilla")).toBeInTheDocument();
    expect(screen.queryByText("Elegí una sucursal para empezar")).toBeNull();
    expect(screen.getAllByText("2 productos con stock").length).toBeGreaterThan(0);
    // Las cantidades que propone la página son el stock de esa sucursal.
    fireEvent.click(screen.getByLabelText("Seleccionar Llavero frutilla"));
    expect(screen.getByLabelText("Cantidad Llavero frutilla")).toHaveValue(24);
  });
});
