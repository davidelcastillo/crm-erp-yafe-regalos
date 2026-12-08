/**
 * @jest-environment jsdom
 *
 * S18/U3: los dos filtros de la lista (Categoría y Ordenar por) usan el
 * desplegable del sistema (`FilterSelect`), que pinta la opción activa con el
 * rosa de la marca como el selector de sucursal. Ya no son `<select>` nativos:
 * ahí el rosa no se puede pintar. Siguen compartiendo el grid de dos columnas.
 */
import { render, screen, fireEvent } from "@testing-library/react";
import { InventoryFilters, INVENTORY_SORT_OPTIONS } from "./InventoryFilters";

const renderFilters = (overrides: Partial<Parameters<typeof InventoryFilters>[0]> = {}) =>
  render(
    <InventoryFilters
      categories={["Limpieza"]}
      selectedCategory={null}
      onCategoryChange={jest.fn()}
      sortBy="code"
      onSortChange={jest.fn()}
      showOnlyLowStock={false}
      onLowStockChange={jest.fn()}
      lowStockCount={3}
      {...overrides}
    />
  );

describe("InventoryFilters — filtros con el desplegable del sistema (S18/U3)", () => {
  it("los dos filtros son FilterSelect y comparten el grid de dos columnas", () => {
    renderFilters();

    const categoria = screen.getByRole("button", { name: "Categoría" });
    const orden = screen.getByRole("button", { name: "Ordenar por" });

    // Un solo `aria-expanded` cada uno: los dos son el control del sistema,
    // no un `<select>`.
    expect(categoria).toHaveAttribute("aria-expanded", "false");
    expect(orden).toHaveAttribute("aria-expanded", "false");
    expect(categoria).not.toHaveClass("field-select");
    // Mismo contenedor: el grid que los pone uno al lado del otro desde `sm`.
    const grid = categoria.closest("div.grid");
    expect(grid).not.toBeNull();
    expect(grid).toBe(orden.closest("div.grid"));
    // El kit no tiene filtro de tipo: la fila no lo pinta.
    expect(screen.queryByRole("button", { name: "Tipo" })).not.toBeInTheDocument();
  });

  it("el filtro de categoría arranca en «Todas» y ofrece la lista de categorías", () => {
    renderFilters({ categories: ["Limpieza", "Alimentos"] });

    const categoria = screen.getByRole("button", { name: "Categoría" });
    expect(categoria).toHaveTextContent("Todas las categorías");

    fireEvent.click(categoria);
    expect(screen.getByRole("button", { name: "Todas las categorías" })).toHaveAttribute(
      "aria-current",
      "true"
    );
    expect(screen.getByRole("button", { name: "Limpieza" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Alimentos" })).toBeInTheDocument();
  });

  it("elegir «Todas las categorías» avisa null", () => {
    const onCategoryChange = jest.fn();
    renderFilters({ selectedCategory: "Alimentos", onCategoryChange });

    fireEvent.click(screen.getByRole("button", { name: "Categoría" }));
    fireEvent.click(screen.getByRole("button", { name: "Todas las categorías" }));

    expect(onCategoryChange).toHaveBeenCalledWith(null);
  });

  it("elegir una categoría avisa su nombre", () => {
    const onCategoryChange = jest.fn();
    renderFilters({ categories: ["Alimentos"], onCategoryChange });

    fireEvent.click(screen.getByRole("button", { name: "Categoría" }));
    fireEvent.click(screen.getByRole("button", { name: "Alimentos" }));

    expect(onCategoryChange).toHaveBeenCalledWith("Alimentos");
  });

  it("el filtro de orden ofrece las opciones de la lista y avisa el valor", () => {
    const onSortChange = jest.fn();
    renderFilters({ onSortChange });

    fireEvent.click(screen.getByRole("button", { name: "Ordenar por" }));
    expect(screen.getByRole("button", { name: "Código" })).toHaveAttribute(
      "aria-current",
      "true"
    );
    for (const option of INVENTORY_SORT_OPTIONS) {
      expect(screen.getByRole("button", { name: option.label })).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole("button", { name: "Stock: mayor a menor" }));
    expect(onSortChange).toHaveBeenCalledWith("stock-desc");
  });
});

/**
 * Pase visual 4: la sucursal y el conmutador de stock bajo dejaron la fila de
 * pestañas del encabezado y ahora viven en la fila de filtros del panel
 * (`.filtros-sis` del kit). El stock bajo es binario: botón con `aria-pressed`,
 * no un `<select>`.
 */
describe("InventoryFilters — sucursal y stock bajo en la fila del panel", () => {
  it("la sucursal entra en la misma fila de filtros, antes del resto", () => {
    renderFilters({ branchFilter: <button type="button">sucursal de prueba</button> });

    const sucursal = screen.getByRole("button", { name: "sucursal de prueba" });
    const categoria = screen.getByRole("button", { name: "Categoría" });
    expect(sucursal.closest("div.grid")).not.toBeNull();
    expect(sucursal.closest("div.grid")).toBe(categoria.closest("div.grid"));
  });

  it("el stock bajo es un conmutador con su recuento y no un select", () => {
    const onLowStockChange = jest.fn();
    renderFilters({ lowStockCount: 4, onLowStockChange });

    const conmutador = screen.getByRole("button", { name: "Stock bajo (4)" });
    expect(conmutador).toHaveAttribute("aria-pressed", "false");
    expect(conmutador).not.toHaveAttribute("aria-expanded");

    fireEvent.click(conmutador);
    expect(onLowStockChange).toHaveBeenCalledWith(true);
  });

  it("encendido queda en cacao, como la pestaña activa del kit", () => {
    renderFilters({ showOnlyLowStock: true, lowStockCount: 2 });

    const conmutador = screen.getByRole("button", { name: "Stock bajo (2)" });
    expect(conmutador).toHaveAttribute("aria-pressed", "true");
    expect(conmutador.className).toContain("bg-ink");
  });
});
