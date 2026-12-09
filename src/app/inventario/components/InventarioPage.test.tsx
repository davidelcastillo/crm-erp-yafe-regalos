/**
 * @jest-environment jsdom
 *
 * InventarioPage.test.tsx — FAB "Agregar producto" + "Nueva categoría" en
 * /inventario (change unificar-productos-inventario, Fase 1 / PR 1).
 *
 * Cubre los escenarios de openspec/specs/inventory-ui/spec.md:
 *  1. FAB visible con aria-label "Agregar producto" sobre la lista cargada.
 *  2. Click en el FAB abre el ProductForm ("Nuevo Producto").
 *  3. Crear producto re-ejecuta getProductsWithBranchStock con los filtros
 *     activos (branch + categoría + búsqueda) sin resetearlos.
 *  4. Crear categoría desde el header → createCategory(name.trim()) y refresh
 *     de getCategoryOptions con Swal de éxito.
 *  5. Categoría duplicada (P2002) → Swal error y lista local sin duplicar.
 *
 * Además verifica la parametrización de AddProductButton (tarea 1.1):
 *  - Modo legacy (sin props): estado interno, abre ProductForm al hacer click.
 *  - Modo controlado (open/onOpenChange): delega la apertura y NUNCA renderiza
 *    el ProductForm interno (D4 del design).
 */
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import type { Product } from "@prisma/client";
import InventarioPage from "../page";
import { AddProductButton } from "@/app/productos/components/AddProductButton";

// Mock de actions de inventario (la página + MoveStockModal + ExportWizard).
jest.mock("@/app/actions/inventory", () => ({
  getProductsWithBranchStock: jest.fn(),
  getBranchInventory: jest.fn(),
  moveStockBatchBetweenBranches: jest.fn(),
  getBranchProductsForExport: jest.fn(),
  exportBranchProductsPdf: jest.fn(),
}));

// BranchFilterDropdown carga sucursales por su cuenta en el mount.
jest.mock("@/app/actions/branch", () => ({
  getBranchOptions: jest.fn(),
}));

// La página y CategorySelector (dentro de ProductForm) usan estas actions.
jest.mock("@/app/actions/category", () => ({
  getCategoryOptions: jest.fn(),
  createCategory: jest.fn(),
}));

// ProductForm importa createProduct/updateProductExtended; LabelSelector y
// MovementsModal consumen searchProducts/getProducts/getProductMovements.
jest.mock("@/app/actions/product", () => ({
  createProduct: jest.fn(),
  updateProductExtended: jest.fn(),
  searchProducts: jest.fn(),
  getProducts: jest.fn(),
  getProductMovements: jest.fn(),
}));

// El alta de prenda (U3) vive en el mismo menú de alta que los productos.
jest.mock("@/app/actions/prenda", () => ({
  createPrenda: jest.fn(),
  updatePrenda: jest.fn(),
  getPrenda: jest.fn(),
}));

jest.mock("@/app/actions/prendaTaxonomy", () => ({
  getCategoriaPrendaOptions: jest.fn(),
  createCategoriaPrenda: jest.fn(),
  getCondicionPrendaOptions: jest.fn(),
  createCondicionPrenda: jest.fn(),
  getEstiloPrendaOptions: jest.fn(),
  createEstiloPrenda: jest.fn(),
  getMedidaTipoOptions: jest.fn(),
}));

jest.mock("sweetalert2", () => ({
  fire: jest.fn().mockResolvedValue({ isConfirmed: true }),
}));

// El wizard de etiquetas llama a la Server Action del PDF (que importa prisma).
jest.mock("@/actions/label-print", () => ({
  generateProductLabels: jest.fn(),
}));

// `push` estable: el paso «Control de stock» navega por router.
const mockPush = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: jest.fn(() => ({
    push: mockPush,
    refresh: jest.fn(),
  })),
  usePathname: jest.fn(() => "/inventario"),
}));

// Mock defensivo de BranchContext (la página ni sus hijos directos lo usan,
// mismo patrón que AddPurchaseButton.test.tsx).
jest.mock("@/lib/context/BranchContext", () => ({
  useBranch: jest.fn(() => ({
    branchId: null,
    branch: null,
    branches: [],
    ready: true,
    setBranchId: jest.fn(),
    refreshBranches: jest.fn(),
  })),
}));

import { getProductsWithBranchStock } from "@/app/actions/inventory";
import { getBranchOptions } from "@/app/actions/branch";
import {
  getCategoryOptions,
  createCategory,
} from "@/app/actions/category";
import {
  createProduct,
  updateProductExtended,
} from "@/app/actions/product";
import {
  getCategoriaPrendaOptions,
  getCondicionPrendaOptions,
  getEstiloPrendaOptions,
  getMedidaTipoOptions,
} from "@/app/actions/prendaTaxonomy";
import Swal from "sweetalert2";

const mockGetProductsWithBranchStock =
  getProductsWithBranchStock as jest.MockedFunction<
    typeof getProductsWithBranchStock
  >;
const mockGetBranchOptions = getBranchOptions as jest.MockedFunction<
  typeof getBranchOptions
>;
const mockGetCategoryOptions = getCategoryOptions as jest.MockedFunction<
  typeof getCategoryOptions
>;
const mockCreateCategory = createCategory as jest.MockedFunction<
  typeof createCategory
>;
const mockCreateProduct = createProduct as jest.MockedFunction<
  typeof createProduct
>;
const mockUpdateProductExtended = updateProductExtended as jest.MockedFunction<
  typeof updateProductExtended
>;
const mockSwalFire = Swal.fire as unknown as jest.Mock;

const branches = [
  { id: 1, name: "Principal" },
  { id: 2, name: "Centro" },
];

const categories = [
  { id: 1, name: "Limpieza" },
  { id: 2, name: "Alimentos" },
];

const createdProduct = {
  id: 1,
  name: "Jabón de Avena",
  description: "-",
  categoryId: null,
  active: true,
  price: 1500,
  code: "JA000",
  codePrefix: "JA",
  createdAt: new Date(),
  updatedAt: new Date(),
  inventory: [],
} as unknown as Product;

const products = [createdProduct];

beforeEach(() => {
  jest.clearAllMocks();
  mockGetProductsWithBranchStock.mockResolvedValue({
    success: true,
    data: products,
  } as never);
  mockGetBranchOptions.mockResolvedValue({
    success: true,
    data: branches,
  } as never);
  mockGetCategoryOptions.mockResolvedValue({
    success: true,
    data: categories,
  } as never);
  mockCreateCategory.mockResolvedValue({
    success: true,
    data: { id: 3, name: "Alimentos" },
  } as never);
  mockCreateProduct.mockResolvedValue({ success: true, data: createdProduct } as never);
  mockUpdateProductExtended.mockResolvedValue({ success: true } as never);
  mockSwalFire.mockResolvedValue({ isConfirmed: true });
  (getCategoriaPrendaOptions as jest.Mock).mockResolvedValue({ success: true, data: [] });
  (getCondicionPrendaOptions as jest.Mock).mockResolvedValue({ success: true, data: [] });
  (getEstiloPrendaOptions as jest.Mock).mockResolvedValue({ success: true, data: [] });
  (getMedidaTipoOptions as jest.Mock).mockResolvedValue({ success: true, data: [] });
});

/** Renderiza la página y espera a que termine el loading inicial (FAB visible). */
async function renderPage() {
  render(<InventarioPage />);
  await screen.findByLabelText("Agregar producto");
}

describe("InventarioPage — FAB crear producto (spec inventory-ui)", () => {
  it("muestra el FAB 'Agregar producto' sobre la lista cargada", async () => {
    await renderPage();

    const fab = screen.getByRole("button", { name: "Agregar producto" });
    expect(fab).toBeInTheDocument();
    // El FAB es el disparador único: aún no hay ProductForm abierto.
    expect(screen.queryByText("Nuevo Producto")).not.toBeInTheDocument();
  });

  it("al tocar el FAB abre el ProductForm 'Nuevo Producto'", async () => {
    await renderPage();

    // Paso previo del alta (S5): el FAB abre el menú y «Un producto» el alta de a uno.
    fireEvent.click(screen.getByLabelText("Agregar producto"));
    fireEvent.click(await screen.findByRole("button", { name: /un producto/i }));

    // Wizard: el paso 1 elige la sucursal (o «Sin sucursal») antes de la ficha.
    expect(await screen.findByText("Nuevo Producto")).toBeInTheDocument();
    expect(screen.getByText(/paso 1 de 2/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /sin sucursal/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /sin sucursal/i }));
    fireEvent.click(screen.getByRole("button", { name: /continuar/i }));

    expect(screen.getByText(/paso 2 de 2/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/nombre/i)).toBeInTheDocument();
  });

  it("'Prenda' abre el formulario de prenda (U3)", async () => {
    await renderPage();

    fireEvent.click(screen.getByLabelText("Agregar producto"));
    fireEvent.click(await screen.findByRole("button", { name: /^prenda/i }));

    const dialogo = await screen.findByRole("dialog", { name: "Nueva prenda" });
    // Wizard (pedido del dueño): primero la sucursal, la ficha va después.
    expect(within(dialogo).getAllByText(/elegí la sucursal/i).length).toBeGreaterThan(0);
    // Y no se abre el alta de producto.
    expect(screen.queryByText("Nuevo Producto")).not.toBeInTheDocument();
  });

  it("'Varios productos' abre el alta masiva y no el ProductForm de alta", async () => {
    await renderPage();

    fireEvent.click(screen.getByLabelText("Agregar producto"));
    fireEvent.click(await screen.findByRole("button", { name: /varios productos/i }));

    // Se abre BulkProductForm en el paso 1 y «Continuar» muestra la primera fila
    // con su acción propia (T15).
    const dialogo = await screen.findByRole("dialog", { name: "Varios productos" });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Continuar" }));
    expect(within(dialogo).getByText("Producto 1")).toBeInTheDocument();
    expect(within(dialogo).getByRole("button", { name: /crear 1 producto/i })).toBeInTheDocument();
    // Y NO se abre el alta individual.
    expect(screen.queryByText("Nuevo Producto")).not.toBeInTheDocument();
  });

  it("crear un producto re-ejecuta getProductsWithBranchStock (sucursal; el resto es local)", async () => {
    await renderPage();

    // Filtro de sucursal: B1 "Principal".
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /todas las sucursales/i })
      ).toBeEnabled();
    });
    fireEvent.click(screen.getByRole("button", { name: /todas las sucursales/i }));
    fireEvent.click(await screen.findByRole("option", { name: "Principal" }));

    // Filtro de categoría: "Limpieza" (id 1). El filtro es un desplegable del
    // sistema (activo en rosa), no un `<select>` nativo: se abre y se elige.
    fireEvent.click(screen.getByRole("button", { name: "Categoría" }));
    fireEvent.click(screen.getByRole("button", { name: "Limpieza" }));

    // Búsqueda "jabón" (debounce 300 ms real → waitFor lo espera).
    fireEvent.change(screen.getByLabelText(/buscar producto/i), {
      target: { value: "jabón" },
    });
    // La búsqueda ya no viaja al servidor (M3): filtra en memoria.
    await waitFor(() => {
      expect(mockGetProductsWithBranchStock).toHaveBeenLastCalledWith({
        branchId: 1,
        activeOnly: true,
      });
    });

    // Abrir el FAB, elegir «Un producto» (paso previo, S5), pasar el wizard de
    // sucursal (sin sucursal: el stock no es lo que se prueba acá) y crear "Jabón de Avena".
    fireEvent.click(screen.getByLabelText("Agregar producto"));
    fireEvent.click(await screen.findByRole("button", { name: /un producto/i }));
    fireEvent.click(await screen.findByRole("button", { name: /sin sucursal/i }));
    fireEvent.click(screen.getByRole("button", { name: /continuar/i }));
    fireEvent.change(await screen.findByLabelText(/nombre/i), {
      target: { value: "Jabón de Avena" },
    });
    fireEvent.change(screen.getByLabelText(/prefijo.*2-4 letras/i), {
      target: { value: "JA" },
    });
    fireEvent.change(screen.getByLabelText(/precio de venta/i), {
      target: { value: "1500" },
    });
    fireEvent.click(screen.getByRole("button", { name: /crear producto/i }));

    // El refetch post-creación mantiene la sucursal activa (sin resetearla); la
    // categoría y la búsqueda siguen aplicadas en memoria.
    await waitFor(() => {
      expect(mockGetProductsWithBranchStock).toHaveBeenLastCalledWith({
        branchId: 1,
        activeOnly: true,
      });
    });
    // El modal se cierra tras el alta exitosa.
    await waitFor(() => {
      expect(screen.queryByText("Nuevo Producto")).not.toBeInTheDocument();
    });
  });

  // M3: buscar y filtrar por categoría es local, como en los modales de stock.
  it("el buscador filtra en memoria y no repite la consulta al servidor", async () => {
    const detergente = {
      ...createdProduct,
      id: 2,
      name: "Detergente Limón",
      code: "DE000",
    } as unknown as Product;
    mockGetProductsWithBranchStock.mockResolvedValue({
      success: true,
      data: [createdProduct, detergente],
    } as never);

    await renderPage();
    expect(screen.getByText("Detergente Limón")).toBeInTheDocument();
    const llamadas = mockGetProductsWithBranchStock.mock.calls.length;

    fireEvent.change(screen.getByLabelText(/buscar producto/i), {
      target: { value: "detergente" },
    });

    await waitFor(() => {
      expect(screen.queryByText("Jabón de Avena")).not.toBeInTheDocument();
    });
    expect(screen.getByText("Detergente Limón")).toBeInTheDocument();
    // Sin nueva consulta: el catálogo se pidió una sola vez.
    expect(mockGetProductsWithBranchStock).toHaveBeenCalledTimes(llamadas);
  });

  it("el filtro de categoría también es local", async () => {
    const detergente = {
      ...createdProduct,
      id: 2,
      name: "Detergente Limón",
      code: "DE000",
      categoryId: 1,
      categorias: [{ category: { id: 1, name: "Limpieza" } }],
    } as unknown as Product;
    mockGetProductsWithBranchStock.mockResolvedValue({
      success: true,
      data: [createdProduct, detergente],
    } as never);

    await renderPage();
    const llamadas = mockGetProductsWithBranchStock.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: "Categoría" }));
    fireEvent.click(screen.getByRole("button", { name: "Limpieza" }));

    await waitFor(() => {
      expect(screen.queryByText("Jabón de Avena")).not.toBeInTheDocument();
    });
    expect(screen.getByText("Detergente Limón")).toBeInTheDocument();
    expect(mockGetProductsWithBranchStock).toHaveBeenCalledTimes(llamadas);
  });

  it("crea una categoría desde el header, refresca opciones y muestra Swal de éxito", async () => {
    await renderPage();

    // El Swal de input confirma con un nombre con espacios (debe trimearse).
    mockSwalFire.mockResolvedValueOnce({ isConfirmed: true, value: "  Alimentos  " });
    mockCreateCategory.mockResolvedValueOnce({
      success: true,
      data: { id: 3, name: "Alimentos" },
    } as never);
    // El refresh post-creación devuelve la lista ampliada.
    mockGetCategoryOptions.mockResolvedValueOnce({
      success: true,
      data: [
        { id: 1, name: "Limpieza" },
        { id: 3, name: "Alimentos" },
      ],
    } as never);

    // «Nueva categoría» vive en el menú ☰ del encabezado (L27).
    fireEvent.click(screen.getByLabelText("Abrir menú"));
    fireEvent.click(screen.getByRole("button", { name: "Nueva categoría" }));

    await waitFor(() => {
      expect(mockCreateCategory).toHaveBeenCalledWith({ name: "Alimentos" });
    });
    // La nueva categoría queda disponible en el selector (refresh real): hay
    // que abrir el desplegable para verla.
    fireEvent.click(screen.getByRole("button", { name: "Categoría" }));
    expect(
      await screen.findByRole("button", { name: "Alimentos" })
    ).toBeInTheDocument();
    // Swal de éxito.
    await waitFor(() => {
      expect(mockSwalFire).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Categoría creada",
          text: 'Se creó "Alimentos"',
          icon: "success",
          confirmButtonColor: "var(--palette-brand-action)",
        })
      );
    });
  });

  it("ante una categoría duplicada muestra Swal error y NO duplica la lista local", async () => {
    await renderPage();

    mockSwalFire.mockResolvedValueOnce({ isConfirmed: true, value: "Alimentos" });
    mockCreateCategory.mockResolvedValueOnce({
      success: false,
      error: "Ya existe una categoría con ese nombre",
    } as never);

    // «Nueva categoría» vive en el menú ☰ del encabezado (L27).
    fireEvent.click(screen.getByLabelText("Abrir menú"));
    fireEvent.click(screen.getByRole("button", { name: "Nueva categoría" }));

    await waitFor(() => {
      expect(mockSwalFire).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Error",
          text: "Ya existe una categoría con ese nombre",
          icon: "error",
        })
      );
    });
    // "Alimentos" aparece UNA sola vez en el selector (no hubo duplicado local).
    fireEvent.click(screen.getByRole("button", { name: "Categoría" }));
    expect(screen.getAllByRole("button", { name: "Alimentos" })).toHaveLength(1);
  });
});

describe("AddProductButton parametrizado (tarea 1.1)", () => {
  it("modo legacy (sin props): abre el ProductForm con estado interno", async () => {
    render(<AddProductButton />);

    expect(screen.queryByText("Nuevo Producto")).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Agregar producto"));

    expect(await screen.findByText("Nuevo Producto")).toBeInTheDocument();
  });

  it("modo controlado: delega la apertura en onOpenChange y NO renderiza el form interno", () => {
    const onOpenChange = jest.fn();
    const { rerender } = render(
      <AddProductButton open={false} onOpenChange={onOpenChange} />
    );

    expect(screen.queryByText("Nuevo Producto")).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Agregar producto"));
    expect(onOpenChange).toHaveBeenCalledWith(true);

    // Aunque la página ponga open=true, el modo controlado NUNCA renderiza
    // el ProductForm interno (D4 — la página renderiza el suyo propio).
    rerender(<AddProductButton open={true} onOpenChange={onOpenChange} />);
    expect(screen.queryByText("Nuevo Producto")).not.toBeInTheDocument();
  });
});
describe("InventarioPage — acceso a inactivos desde PC (S1)", () => {
  it("la barra de acciones del encabezado lleva a /inventario/inactivos", async () => {
    await renderPage();

    // La tarjeta de celular ya existía; lo pedido es el acceso desde la barra
    // de PC, que es el contenedor `hidden md:flex` del encabezado.
    // Las acciones de la sección viven en el submenú de la barra de PC.
    const barraDePc = within(
      screen.getByRole("navigation", { name: "Secciones" })
    ).getByRole("link", { name: /^Inactivos/ });

    expect(barraDePc).toHaveAttribute("href", "/inventario/inactivos");
  });
});

// T25/S24: el dueño sacó de /inventario las dos bandas de acción («Stock» e
// «Imprimir»). La función no se perdió: entrada/salida y transferencia viven en
// `/inventario/movimientos`, el control en `/inventario/control` y la lista de
// precios y las etiquetas en `/etiquetas`. Cada caso de abajo afirma qué queda
// en la página (el destino en el sidebar y en el ☰) en vez del botón que ya no.
const navSecciones = () =>
  within(screen.getByRole("navigation", { name: "Secciones" }));

describe("InventarioPage — impresión y stock se navegan, no se abren desde acá (T25)", () => {
  it("«Imprimir» salió de la barra: la función es el destino /etiquetas", async () => {
    await renderPage();

    // Antes esta barra abría el menú «Imprimir» con el wizard de etiquetas
    // adentro; ahora la página de etiquetas hace ese trabajo (S24).
    expect(navSecciones().queryByRole("button", { name: /^Imprimir/ })).toBeNull();
    expect(navSecciones().getByRole("link", { name: "Etiquetas" })).toHaveAttribute(
      "href",
      "/etiquetas"
    );
  });

  it("la banda de celular ya no existe: sin tarjetas de acción ni wizard de etiquetas", async () => {
    await renderPage();

    // Ni el grupo de la banda, ni la pista de la tarjeta, ni el modal que abría.
    expect(
      screen.queryByRole("group", { name: "Acciones de la página" })
    ).toBeNull();
    expect(screen.queryByText(/Lista y etiquetas/)).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Etiquetas de precio" })).toBeNull();
    // La acción propia de la página sigue siendo el alta: no quedó sin acciones.
    expect(screen.getByLabelText("Agregar producto")).toBeInTheDocument();
  });

  it("las funciones de stock son destinos del sidebar: movimientos y control", async () => {
    await renderPage();

    // Antes había un menú «Stock» de tres pasos; ahora son páginas propias. El
    // conmutador «Stock bajo (N)» es otra cosa y sigue en el panel.
    expect(
      screen.queryByRole("button", { name: /Mover, entrada\/salida y control/ })
    ).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Stock" })).toBeNull();
    expect(screen.getByRole("button", { name: "Stock bajo (1)" })).toBeInTheDocument();
    expect(navSecciones().getByRole("link", { name: "Movimientos de stock" })).toHaveAttribute(
      "href",
      "/inventario/movimientos"
    );
    expect(navSecciones().getByRole("link", { name: "Control de stock" })).toHaveAttribute(
      "href",
      "/inventario/control"
    );
  });

  it("los pasos del viejo menú de stock no quedan sueltos en la página", async () => {
    await renderPage();

    // «Mover stock» y «Entrada / Salida» eran pasos del menú: ya no hay botones
    // que los abran desde inventario (entrada/salida es un movimiento).
    for (const vieja of [/Mover stock/, /Entrada \/ Salida/]) {
      expect(screen.queryByRole("button", { name: vieja })).toBeNull();
    }
    // El ☰ del celular sí lleva a la página donde se hacen: no se perdió el acceso.
    fireEvent.click(screen.getByLabelText("Abrir menú"));
    const menu = screen.getByLabelText("Menú de Inventario");
    expect(
      within(menu).getByRole("link", { name: "Movimientos de stock" })
    ).toHaveAttribute("href", "/inventario/movimientos");
  });

  it("«Control de stock» es un link de la navegación: la página ya no empuja la ruta", async () => {
    await renderPage();

    // Antes el paso «Control de stock» del menú hacía router.push; hoy el destino
    // es un link real y la página no navega por su cuenta (R5).
    expect(navSecciones().getByRole("link", { name: "Control de stock" })).toHaveAttribute(
      "href",
      "/inventario/control"
    );
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("«Mover stock» ya no abre su modal acá: la transferencia vive en movimientos", async () => {
    await renderPage();

    // El modal de mover/transferir se retiró de la página junto con la banda; el
    // archivo del componente sigue en components/ para la página de movimientos.
    expect(screen.queryByRole("dialog", { name: "Mover Stock" })).toBeNull();
    expect(navSecciones().getByRole("link", { name: "Movimientos de stock" })).toHaveAttribute(
      "href",
      "/inventario/movimientos"
    );
  });
});

describe("InventarioPage — «Inactivos» sigue en el menú ☰ (S3)", () => {
  it("«Inactivos» se alcanza desde el menú ☰", async () => {
    await renderPage();

    fireEvent.click(screen.getByLabelText("Abrir menú"));
    const menu = screen.getByLabelText("Menú de Inventario");

    expect(within(menu).getByRole("link", { name: "Inactivos" })).toHaveAttribute(
      "href",
      "/inventario/inactivos"
    );
  });

  // Prueba visual del usuario (S18, U3): «Sacar control de stock del menu de
  // hamburguesa, ya esta en los botones principales». Desde T25 esos botones
  // principales («Stock» e «Imprimir») salieron por pedido del dueño (S24), así
  // que el ☰ y el sidebar son el único camino: el caso sigue afirmando eso.
  it("«Control de stock» es un destino del menú ☰ y ya no un paso de «Stock»", async () => {
    await renderPage();

    fireEvent.click(screen.getByLabelText("Abrir menú"));
    const menu = screen.getByLabelText("Menú de Inventario");

    expect(
      within(menu).getByRole("link", { name: "Control de stock" })
    ).toHaveAttribute("href", "/inventario/control");

    // El menú de pasos de la página no existe más: no hay «Stock» que abrir.
    fireEvent.click(screen.getByLabelText("Cerrar menú"));
    expect(screen.queryByRole("dialog", { name: "Stock" })).toBeNull();
    // Y el destino está también en el sidebar de escritorio, no sólo en el ☰.
    expect(
      within(screen.getByRole("navigation", { name: "Secciones" })).getByRole("link", {
        name: "Control de stock",
      })
    ).toHaveAttribute("href", "/inventario/control");
  });
});

describe("Inventario: buscador en la fila del encabezado (S16)", () => {
  it("el buscador vive en la fila del encabezado, fuera del panel de la lista", async () => {
    render(<InventarioPage />);

    // Aparece recién cuando la página terminó de cargar (antes muestra esqueletos).
    const buscador = await screen.findByPlaceholderText("Buscar producto...");
    // Pase visual 3: el encabezado es la fila del kit (`main-head`) y la página
    // dejó de usar vidrio, así que la tarjeta `glass-strong` ya no existe. Lo que
    // sigue valiendo es que el buscador está en el encabezado y no en el panel.
    expect(buscador.closest("[data-inventario-head]")).not.toBeNull();
    expect(buscador.closest("[data-inventario-panel]")).toBeNull();
    expect(buscador.closest(".glass-strong")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Filtro por categoría (pedido del dueño: «el tipo lo saquemos directamente del
// selector»). Una sola lista: las categorías de prenda (`CategoriaPrenda`) y
// las de producto (`Category`) se juntan por nombre, porque son tablas
// distintas y sus ids se pisan.
// ---------------------------------------------------------------------------
const prendaRemera = {
  ...createdProduct,
  id: 10,
  name: "Remera Vintage",
  code: "RP000",
  codePrefix: "RP",
  categoryId: null,
  kind: "PRENDA",
  prenda: { categoriaId: 5, categoria: { id: 5, name: "Remeras" } },
} as unknown as Product;

const prendaPantalon = {
  ...createdProduct,
  id: 11,
  name: "Pantalón Cargo",
  code: "RPI000",
  codePrefix: "RPI",
  categoryId: null,
  kind: "PRENDA",
  prenda: { categoriaId: 6, categoria: { id: 6, name: "Pantalones" } },
} as unknown as Product;

const categoriasPrenda = [
  { id: 5, name: "Remeras", esUnicaPorDefecto: true, codePrefix: "RP" },
  { id: 6, name: "Pantalones", esUnicaPorDefecto: false, codePrefix: "RPI" },
];

describe("InventarioPage — filtro por categoría (prenda y producto)", () => {
  beforeEach(() => {
    mockGetProductsWithBranchStock.mockResolvedValue({
      success: true,
      data: [createdProduct, prendaRemera, prendaPantalon],
    } as never);
    (getCategoriaPrendaOptions as jest.Mock).mockResolvedValue({
      success: true,
      data: categoriasPrenda,
    });
  });

  it("la fila de filtros ya no tiene «Tipo»", async () => {
    await renderPage();

    expect(screen.queryByRole("button", { name: "Tipo" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Categoría" })).toBeInTheDocument();
  });

  it("el selector de categoría junta las de prenda y las de producto", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Categoría" }));

    expect(await screen.findByRole("button", { name: "Remeras" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pantalones" })).toBeInTheDocument();
    // La de producto sigue estando: la lista es una sola.
    expect(screen.getByRole("button", { name: "Limpieza" })).toBeInTheDocument();
  });

  it("elegir una categoría de prenda acota la lista por nombre", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Categoría" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remeras" }));

    await waitFor(() => {
      expect(screen.queryByText("Pantalón Cargo")).not.toBeInTheDocument();
    });
    expect(screen.getByText("Remera Vintage")).toBeInTheDocument();
    expect(screen.queryByText("Jabón de Avena")).not.toBeInTheDocument();
  });

  it("se combina con la sucursal y con la búsqueda", async () => {
    await renderPage();

    // Sucursal: «Principal» (el filtro de servidor sigue viajando).
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /todas las sucursales/i })).toBeEnabled();
    });
    fireEvent.click(screen.getByRole("button", { name: /todas las sucursales/i }));
    fireEvent.click(await screen.findByRole("option", { name: "Principal" }));
    await waitFor(() => {
      expect(mockGetProductsWithBranchStock).toHaveBeenLastCalledWith({
        branchId: 1,
        activeOnly: true,
      });
    });

    // Búsqueda: queda solo la prenda que coincide con el término.
    fireEvent.change(screen.getByLabelText(/buscar producto/i), {
      target: { value: "pantalón" },
    });

    await waitFor(() => {
      expect(screen.queryByText("Remera Vintage")).not.toBeInTheDocument();
    });
    expect(screen.getByText("Pantalón Cargo")).toBeInTheDocument();
    expect(mockGetProductsWithBranchStock).toHaveBeenLastCalledWith({
      branchId: 1,
      activeOnly: true,
    });
  });
});

// ---------------------------------------------------------------------------
// Pase visual 4 contra el kit (`polkalinas-html/sistema/prendas.html`):
// ☰ a la izquierda de la barra cacao, el resumen adentro de `.mob-head` en el
// celular y bajo el `h1` de `.main-head` en escritorio, la sucursal y el stock
// bajo dentro del panel, las dos tarjetas de acción con color y el alta como un
// solo nodo (píldora flotante en el celular, inline en el encabezado en PC).
// ---------------------------------------------------------------------------
const conStock = {
  ...createdProduct,
  id: 9,
  name: "Detergente con stock",
  code: "DE001",
  inventory: [
    {
      id: 1,
      branchId: 1,
      productId: 9,
      stock: 20,
      lastUpdated: new Date(),
      branch: { id: 1, name: "Principal" },
    },
  ],
} as unknown as Product;

describe("InventarioPage — pase visual 4 (barra cacao y fila de filtros)", () => {
  it("el ☰ va primero en la barra cacao: menú, logo y título", async () => {
    await renderPage();

    const menu = screen.getByLabelText("Abrir menú");
    const barra = menu.closest("header");
    expect(barra).not.toBeNull();
    // El disparador del menú abre la barra: es el primer hijo del encabezado.
    expect((barra as HTMLElement).firstElementChild).toBe(menu);

    const titulo = within(barra as HTMLElement).getByRole("heading", {
      name: "Inventario",
    });
    // Y el título sigue después de él, como en `.mob-head`.
    expect(
      menu.compareDocumentPosition(titulo) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("el resumen vive en la barra cacao y también bajo el h1 de escritorio", async () => {
    await renderPage();

    const resumenes = screen.getAllByText(
      /\d+ productos · \d+ con stock bajo · \d+ unidades/
    );
    // Mismo texto, dos lugares del kit: `.mob-head small` y `.main-head p`.
    expect(resumenes).toHaveLength(2);
    expect(resumenes.filter((n) => n.closest("header") !== null)).toHaveLength(1);
    expect(
      resumenes.filter((n) => n.closest("[data-inventario-head]") !== null)
    ).toHaveLength(1);
    // Recuentos reales del fixture: 1 producto, 0 unidades (sin stock).
    expect(screen.getAllByText("1 productos · 1 con stock bajo · 0 unidades")).toHaveLength(2);
  });

  it("la fila de pestañas desapareció: «Todos (N)» ya no existe", async () => {
    await renderPage();

    expect(screen.queryByRole("button", { name: /^Todos \(/ })).toBeNull();
    // El stock bajo no se perdió: es un conmutador dentro del panel.
    const panel = document.querySelector("[data-inventario-panel]");
    expect(panel).not.toBeNull();
    const stockBajo = screen.getByRole("button", { name: "Stock bajo (1)" });
    expect(panel?.contains(stockBajo)).toBe(true);
    expect(stockBajo).toHaveAttribute("aria-pressed", "false");
  });

  it("la sucursal dejó el encabezado y vive en la fila de filtros del panel", async () => {
    await renderPage();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /todas las sucursales/i })).toBeEnabled();
    });
    const sucursal = screen.getByRole("button", { name: /todas las sucursales/i });
    const panel = document.querySelector("[data-inventario-panel]");
    expect(panel?.contains(sucursal)).toBe(true);
    expect(sucursal.closest("[data-inventario-head]")).toBeNull();
  });

  it("el conmutador «Stock bajo (N)» sigue filtrando la lista", async () => {
    mockGetProductsWithBranchStock.mockResolvedValue({
      success: true,
      data: [createdProduct, conStock],
    } as never);

    await renderPage();
    expect(screen.getByText("Detergente con stock")).toBeInTheDocument();

    const stockBajo = screen.getByRole("button", { name: "Stock bajo (1)" });
    fireEvent.click(stockBajo);

    await waitFor(() => {
      expect(screen.queryByText("Detergente con stock")).not.toBeInTheDocument();
    });
    expect(screen.getByText("Jabón de Avena")).toBeInTheDocument();
    expect(stockBajo).toHaveAttribute("aria-pressed", "true");
  });

  // T25: sin banda de acciones el orden de la página es el de R1, y el caso lo
  // verifica sobre el DOM: encabezado con su buscador, después el panel blanco.
  it("el orden es encabezado → buscador → panel, sin banda de acciones en el medio", async () => {
    await renderPage();

    const encabezado = document.querySelector("[data-inventario-head]") as HTMLElement;
    const panel = document.querySelector("[data-inventario-panel]") as HTMLElement;
    expect(encabezado).not.toBeNull();
    expect(panel).not.toBeNull();

    // El buscador vive en el encabezado (no quedó suelto) y el panel viene después.
    const buscador = screen.getByPlaceholderText("Buscar producto...");
    expect(encabezado.contains(buscador)).toBe(true);
    expect(
      encabezado.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    // El panel sigue abriendo con su fila de filtros y siguiendo con la lista.
    expect(panel.contains(screen.getByRole("button", { name: "Stock bajo (1)" }))).toBe(true);
    expect(panel.contains(screen.getByText("Jabón de Avena"))).toBe(true);
    expect(screen.queryByRole("group", { name: "Acciones de la página" })).toBeNull();
  });

  it("el alta de producto es un solo nodo: flotante en celular, inline en el encabezado de PC", async () => {
    await renderPage();

    const alta = screen.getAllByLabelText("Agregar producto");
    // Un segundo nodo con el mismo `aria-label` rompería el acceso por nombre.
    expect(alta).toHaveLength(1);
    expect(alta[0].closest("[data-inventario-head]")).not.toBeNull();
    expect(alta[0].className).toContain("fixed");
    expect(alta[0].className).toContain("md:static");
  });
});

describe("InventarioPage — la cáscara está en carga (S3)", () => {
  it("pinta el sidebar con «Inventario» activo mientras el catálogo carga", () => {
    render(<InventarioPage />);

    expect(screen.getByText("Cargando inventario...")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Inventario" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    // El submenú de la sección también está desde el primer frame: «Inactivos»
    // es la única acción propia que le queda a Inventario tras T25.
    expect(
      within(screen.getByRole("navigation", { name: "Secciones" })).getByRole("link", {
        name: "Inactivos",
      })
    ).toHaveAttribute("href", "/inventario/inactivos");
  });
});

describe("InventarioPage — sidebar comprimido a íconos (S19)", () => {
  it("comprime la barra por debajo de xl y deja el nombre de cada destino accesible", () => {
    render(<InventarioPage />);

    const activo = screen.getByRole("link", { name: "Inventario" });
    const sidebar = activo.closest("aside") as HTMLElement;
    expect(sidebar).not.toBeNull();

    // 76 px de íconos entre md y xl; los 248 px con texto vuelven en xl.
    const contenedor = sidebar.parentElement as HTMLElement;
    expect(contenedor.className).toContain("md:grid-cols-[76px_minmax(0,1fr)]");
    expect(contenedor.className).toContain("xl:grid-cols-[248px_minmax(0,1fr)]");

    // Cada destino conserva su nombre en `aria-label` y `title`: en modo íconos
    // el texto no se pinta y el acceso no puede quedar mudo.
    const destinos = within(sidebar).getAllByRole("link");
    expect(destinos.length).toBeGreaterThan(0);
    for (const destino of destinos) {
      const nombre = destino.getAttribute("aria-label");
      expect(nombre).toBeTruthy();
      expect(destino).toHaveAttribute("title", nombre as string);
    }

    // El ítem activo sigue marcado con el fondo rosa, también comprimido.
    expect(activo.className).toContain("bg-brand-rosa");
    // Y su texto visible aparece recién en xl, no truncado.
    expect(activo.querySelector("span")?.className).toContain("xl:inline");

    // Los encabezados de grupo se ocultan en modo comprimido: son cuatro y
    // ninguno se pinta antes de xl.
    const grupos = sidebar.querySelectorAll("nav p");
    expect(grupos).toHaveLength(4);
    grupos.forEach((grupo) => {
      expect((grupo as HTMLElement).className).toContain("xl:block");
    });
  });
});
