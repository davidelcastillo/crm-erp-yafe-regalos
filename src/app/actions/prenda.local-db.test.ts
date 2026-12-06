/** @jest-environment node */

/**
 * Alta de prenda contra la base local (`npm run test:local-db`).
 *
 * Lo que recién acá se puede probar: el código `PK…` sale del generador real
 * con su advisory lock, la ficha completa queda escrita en Postgres, la fila de
 * inventario y el movimiento `ENTRY` coinciden con el comprobante, y una falla
 * DESPUÉS del insert del producto no deja nada a medias (atomicidad
 * multi-sentencia).
 */

jest.setTimeout(60000);

const sufijo = Math.floor(1000 + Math.random() * 9000);
const marca = `QA prenda ${sufijo}`;
const CODIGO_SUCURSAL = `QP${sufijo}`;
const NOMBRE_SUCURSAL = `${marca} deposito`;

type Cliente = (typeof import("@/lib/prisma"))["prisma"];
type Acciones = typeof import("@/app/actions/prenda");

let prisma: Cliente;
let acciones: Acciones;
let branchId = 0;
let categoriaId = 0;
let condicionId = 0;
let estiloId = 0;
let estiloId2 = 0;
let medidaTipoId = 0;

const limpiarProductos = async () => {
  // `PrendaDetalle`, estilos, medidas, publicaciones, inventario y movimientos
  // cuelgan del producto con `onDelete: Cascade`.
  await prisma.product.deleteMany({ where: { name: { startsWith: marca } } });
};

describe("createPrenda (integración, base local)", () => {
  beforeAll(async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "development";
    jest.resetModules();

    prisma = (await import("@/lib/prisma")).prisma;
    acciones = await import("@/app/actions/prenda");

    await limpiarProductos();
    // Compras de corridas previas que retienen la sucursal por el FK.
    await prisma.purchase.deleteMany({ where: { branch: { code: CODIGO_SUCURSAL } } });
    await prisma.branch.deleteMany({ where: { code: CODIGO_SUCURSAL } });
    await prisma.categoriaPrenda.deleteMany({ where: { name: { startsWith: marca } } });
    await prisma.condicionPrenda.deleteMany({ where: { name: { startsWith: marca } } });
    await prisma.estiloPrenda.deleteMany({ where: { name: { startsWith: marca } } });
    await prisma.medidaTipo.deleteMany({ where: { name: { startsWith: marca } } });

    // `authUserId` no nulo: el poblador de sucursales lo exigiría después.
    const sucursal = await prisma.branch.create({
      data: { name: NOMBRE_SUCURSAL, code: CODIGO_SUCURSAL, authUserId: `qa-prenda-${sufijo}` },
    });
    branchId = sucursal.id;

    categoriaId = (
      await prisma.categoriaPrenda.create({
        data: { name: `${marca} categoria`, esUnicaPorDefecto: true, codePrefix: "QP" },
      })
    ).id;
    condicionId = (
      await prisma.condicionPrenda.create({ data: { name: `${marca} condicion` } })
    ).id;
    estiloId = (await prisma.estiloPrenda.create({ data: { name: `${marca} estilo uno` } })).id;
    estiloId2 = (await prisma.estiloPrenda.create({ data: { name: `${marca} estilo dos` } })).id;
    medidaTipoId = (await prisma.medidaTipo.create({ data: { name: `${marca} axila` } })).id;
  });

  afterAll(async () => {
    await limpiarProductos();
    await prisma.categoriaPrenda.deleteMany({ where: { id: categoriaId } });
    await prisma.condicionPrenda.deleteMany({ where: { id: condicionId } });
    await prisma.estiloPrenda.deleteMany({ where: { id: { in: [estiloId, estiloId2] } } });
    await prisma.medidaTipo.deleteMany({ where: { id: medidaTipoId } });
    // Las compras del alta referencian la sucursal: sin esto, el FK la retiene.
    await prisma.purchase.deleteMany({ where: { branchId } });
    await prisma.branch.deleteMany({ where: { id: branchId } });
    await prisma.$disconnect();
  });

  const altaUnica = (nombre: string) => ({
    nombre,
    descripcion: "Segunda mano",
    precio: 12000,
    costo: 4000,
    categoriaPrendaId: categoriaId,
    talles: [{ talle: "Único", cantidad: 1 }],
    condicionId,
    detalleCondicion: "Mancha chica",
    detalleIntervencion: "",
    estilos: [estiloId, estiloId2],
    medidas: [{ medidaTipoId, valorCm: 48.5 }],
    esUnica: true,
    branchId,
    publicadaEn: ["Web", "Instagram"],
  });

  it("crea la prenda completa, deja el stock, el movimiento y su comprobante", async () => {
    const resultado = await acciones.createPrenda(altaUnica(`${marca} campera`));

    expect(resultado.success).toBe(true);
    if (!resultado.success) return;
    const { product, receipt } = resultado.data;
    // Con sucursal el alta siempre devuelve su comprobante (sin sucursal sería null).
    expect(receipt).not.toBeNull();
    if (!receipt) throw new Error("El alta con sucursal tiene que devolver su comprobante");
    const productId = product.id;

    // Código del generador real, con el prefijo de la categoría (U8).
    expect(product.code).toMatch(/^QP\d{3}$/);
    expect(product.code).toBe(
      await prisma.product
        .findUnique({ where: { id: productId }, select: { code: true } })
        .then((p) => p?.code)
    );

    // Producto + ficha.
    const fila = await prisma.product.findUnique({
      where: { id: productId },
      select: {
        kind: true,
        codePrefix: true,
        name: true,
        description: true,
        price: true,
        prenda: {
          select: {
            esUnica: true,
            categoriaId: true,
            condicionId: true,
            detalleCondicion: true,
            detalleIntervencion: true,
            costo: true,
            estilos: { select: { estiloId: true } },
            medidas: { select: { medidaTipoId: true, valorCm: true } },
            talles: { select: { talle: true, cantidad: true } },
          },
        },
        publicaciones: { select: { canal: true } },
      },
    });
    expect(fila?.kind).toBe("PRENDA");
    expect(fila?.codePrefix).toBe("QP");
    expect(Number(fila?.price)).toBe(12000);
    expect(fila?.prenda).toMatchObject({
      esUnica: true,
      categoriaId,
      condicionId,
      detalleCondicion: "Mancha chica",
      detalleIntervencion: null,
    });
    expect(fila?.prenda?.talles).toEqual([{ talle: "Único", cantidad: 1 }]);
    expect(Number(fila?.prenda?.costo)).toBe(4000);
    expect(fila?.prenda?.estilos.map((e) => e.estiloId).sort()).toEqual([estiloId, estiloId2].sort());
    expect(fila?.prenda?.medidas).toHaveLength(1);
    expect(Number(fila?.prenda?.medidas[0].valorCm)).toBe(48.5);
    expect(fila?.publicaciones.map((p) => p.canal).sort()).toEqual(["Instagram", "Web"]);

    // Stock y movimiento de ingreso.
    expect(
      await prisma.branchInventory.findUnique({
        where: { branchId_productId: { branchId, productId } },
        select: { stock: true },
      })
    ).toEqual({ stock: 1 });

    const movimientos = await prisma.branchMovement.findMany({
      where: { productId },
      select: { movementType: true, quantity: true, reference: true, performedBy: true, branchId: true },
    });
    expect(movimientos).toEqual([
      {
        movementType: "ENTRY",
        quantity: 1,
        reference: "ALTA DE PRENDA",
        performedBy: "test@feria.test",
        branchId,
      },
    ]);

    // Comprobante: cabecera de la sucursal y la fila con el saldo real.
    expect(receipt).toMatchObject({
      movementType: "ENTRY",
      branchId,
      branchName: NOMBRE_SUCURSAL,
      branchCode: CODIGO_SUCURSAL,
      reference: "ALTA DE PRENDA",
    });
    expect(Number.isNaN(Date.parse(receipt.date))).toBe(false);
    expect(receipt.rows).toEqual([
      { productId, code: product.code, name: product.name, price: 12000, quantity: 1, stock: 1 },
    ]);

    // S2: la compra del alta queda registrada en la sucursal, sin tocar stock.
    const compras = await prisma.purchase.findMany({
      where: { branchId, items: { some: { productId } } },
      select: { totalAmount: true, items: { select: { price: true, quantity: true, subtotal: true } } },
    });
    expect(compras).toHaveLength(1);
    expect(Number(compras[0].totalAmount)).toBe(4000);
    expect(compras[0].items).toHaveLength(1);
    expect(Number(compras[0].items[0].price)).toBe(4000);
    expect(compras[0].items[0].quantity).toBe(1);
    expect(Number(compras[0].items[0].subtotal)).toBe(4000);

    // El PDF del comprobante se arma con este snapshot.
    const { generateStockMovementPdf } = await import("@/lib/utils/stock-movement-pdf");
    expect((await generateStockMovementPdf(receipt)).byteLength).toBeGreaterThan(0);

    // La ficha se puede volver a leer tal como la espera el formulario.
    expect(await acciones.getPrenda(productId)).toMatchObject({
      success: true,
      data: {
        id: productId,
        categoriaPrendaId: categoriaId,
        condicionId,
        esUnica: true,
        estilos: expect.arrayContaining([estiloId, estiloId2]),
        publicadaEn: expect.arrayContaining(["Web", "Instagram"]),
      },
    });
  });

  it("los códigos de prenda siguen la secuencia del prefijo de su categoría", async () => {
    const primera = await acciones.createPrenda(altaUnica(`${marca} remera a`));
    const segunda = await acciones.createPrenda(altaUnica(`${marca} remera b`));

    expect(primera.success).toBe(true);
    expect(segunda.success).toBe(true);
    if (!primera.success || !segunda.success) return;

    const a = Number(primera.data.product.code.slice(2));
    const b = Number(segunda.data.product.code.slice(2));
    expect(b).toBe(a + 1);
  });

  it("si una escritura falla después del insert del producto, no queda nada a medias", async () => {
    const nombre = `${marca} atomica`;
    // Con `categoriaId`: el conteo de fichas se limita a esta suite. Sin el
    // alcance, la cuenta total compite con otras suites que crean prendas en
    // paralelo y el assert es una carrera.
    const antes = await Promise.all([
      prisma.product.count({ where: { name: nombre } }),
      prisma.prendaDetalle.count({ where: { categoriaId } }),
      prisma.branchInventory.count({ where: { branchId } }),
      prisma.branchMovement.count({ where: { branchId } }),
    ]);

    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
    // `costo` no entra en el DECIMAL(10,2) de `PrendaDetalle`: el producto ya se
    // insertó y la falla ocurre en la escritura siguiente de la transacción.
    const resultado = await acciones.createPrenda({ ...altaUnica(nombre), costo: 1e9 });
    consoleError.mockRestore();

    expect(resultado).toEqual({ success: false, error: "Error al crear la prenda" });
    expect(
      await Promise.all([
        prisma.product.count({ where: { name: nombre } }),
        prisma.prendaDetalle.count({ where: { categoriaId } }),
        prisma.branchInventory.count({ where: { branchId } }),
        prisma.branchMovement.count({ where: { branchId } }),
      ])
    ).toEqual(antes);
  });
});

// ===========================================================================
// Stock por combinación (talle + variante) contra la base real.
//
// El stock de cada combinación vive en `PrendaTalle.cantidad` (por producto) y
// el de la sucursal en `BranchInventory.stock`, que sigue siendo la suma (S3).
// Una operación por combinación toca las dos cosas y deja su `BranchMovement`
// con talle/variante; una combinación inexistente o insuficiente se rechaza
// nombrando producto y combinación (S4).
// ===========================================================================
describe("stock por combinación (integración, base local)", () => {
  const marcaCombo = `QA combo ${sufijo}`;
  const CODIGO_DESTINO = `QW${sufijo}`;
  const ACTOR_COMBO = `qa-combo-${sufijo}@local`;

  let prendaId = 0;
  let simpleId = 0;
  let origenId = 0;
  let destinoId = 0;
  let categoriaCombo = 0;
  let condicionCombo = 0;

  const combinacion = async (talle: string, variante = "") =>
    (
      await prisma.prendaTalle.findUnique({
        where: { productId_talle_variante: { productId: prendaId, talle, variante } },
        select: { cantidad: true },
      })
    )?.cantidad ?? null;

  const stockSucursal = async (branch: number, productId: number) =>
    (
      await prisma.branchInventory.findFirst({
        where: { branchId: branch, productId },
        select: { stock: true },
      })
    )?.stock ?? null;

  beforeAll(async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "development";

    prisma = (await import("@/lib/prisma")).prisma;
    acciones = await import("@/app/actions/prenda");

    categoriaCombo = (
      await prisma.categoriaPrenda.create({
        data: { name: `${marcaCombo} categoria`, codePrefix: "QC" },
      })
    ).id;
    condicionCombo = (
      await prisma.condicionPrenda.create({ data: { name: `${marcaCombo} condicion` } })
    ).id;

    const [origen, destino] = await Promise.all([
      prisma.branch.create({
        data: {
          name: `${marcaCombo} origen`,
          code: `QC${sufijo}`,
          authUserId: `qa-combo-origen-${sufijo}`,
        },
      }),
      prisma.branch.create({
        data: {
          name: `${marcaCombo} destino`,
          code: CODIGO_DESTINO,
          authUserId: `qa-combo-destino-${sufijo}`,
        },
      }),
    ]);
    origenId = origen.id;
    destinoId = destino.id;

    // Dos combinaciones: «20» sin variante y «24 / Rojo».
    const alta = await acciones.createPrenda({
      nombre: `${marcaCombo} pollera`,
      descripcion: "",
      precio: 1000,
      costo: 0,
      categoriaPrendaId: categoriaCombo,
      talles: [
        { talle: "20", cantidad: 2 },
        { talle: "24", cantidad: 3, variante: "Rojo" },
      ],
      condicionId: condicionCombo,
      esUnica: false,
      branchId: origenId,
      publicadaEn: [],
    });
    if (!alta.success) throw new Error(`No se pudo crear la prenda del caso: ${alta.error}`);
    prendaId = alta.data.product.id;

    simpleId = (
      await prisma.product.create({
        data: { name: `${marcaCombo} simple`, code: `QX${sufijo}`, price: 500 },
      })
    ).id;
    await prisma.branchInventory.create({
      data: { branchId: origenId, productId: simpleId, stock: 10 },
    });
  });

  afterAll(async () => {
    await prisma.sale.deleteMany({ where: { branchId: { in: [origenId, destinoId] } } });
    await prisma.branchMovement.deleteMany({
      where: { productId: { in: [prendaId, simpleId] } },
    });
    await prisma.branchInventory.deleteMany({
      where: { branchId: { in: [origenId, destinoId] } },
    });
    await prisma.product.deleteMany({ where: { name: { startsWith: marcaCombo } } });
    await prisma.categoriaPrenda.deleteMany({ where: { id: categoriaCombo } });
    await prisma.condicionPrenda.deleteMany({ where: { id: condicionCombo } });
    await prisma.branch.deleteMany({ where: { id: { in: [origenId, destinoId] } } });
    await prisma.$disconnect();
  });

  it("getCombinacionesDisponibles lee el stock de cada combinación", async () => {
    const { getCombinacionesDisponibles } = await import("@/app/actions/inventory");

    expect(
      await getCombinacionesDisponibles({ branchId: origenId, productId: prendaId })
    ).toEqual({
      success: true,
      data: [
        { talle: "20", variante: "", stock: 2 },
        { talle: "24", variante: "Rojo", stock: 3 },
      ],
    });

    // Un producto sin talles no tiene combinaciones.
    expect(await getCombinacionesDisponibles({ branchId: origenId, productId: simpleId })).toEqual({
      success: true,
      data: [],
    });

    const sucursalInvalida = await getCombinacionesDisponibles({
      branchId: destinoId + 100_000,
      productId: prendaId,
    });
    expect(sucursalInvalida.success).toBe(false);
  });

  it("ENTRY por combinación suma al talle y deja el movimiento con su combinación", async () => {
    const { adjustBranchStockBatch } = await import("@/app/actions/inventory");
    const reference = `ENTRADA combo ${sufijo}`;

    const resultado = await adjustBranchStockBatch({
      branchId: origenId,
      movementType: "ENTRY",
      items: [{ productId: prendaId, quantity: 2, talle: "20" }],
      reference,
      performedBy: ACTOR_COMBO,
    });

    expect(resultado.success).toBe(true);
    expect(await combinacion("20")).toBe(4);
    expect(await stockSucursal(origenId, prendaId)).toBe(7);

    const filas = await prisma.branchMovement.findMany({ where: { reference } });
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      movementType: "ENTRY",
      quantity: 2,
      talle: "20",
      variante: null,
    });
  });

  it("rechaza una combinación inexistente nombrando producto y combinación", async () => {
    const { adjustBranchStockBatch } = await import("@/app/actions/inventory");
    const reference = `INEXISTENTE ${sufijo}`;

    const resultado = await adjustBranchStockBatch({
      branchId: origenId,
      movementType: "ENTRY",
      items: [{ productId: prendaId, quantity: 1, talle: "26" }],
      reference,
      performedBy: ACTOR_COMBO,
    });

    expect(resultado.success).toBe(false);
    if (resultado.success) return;
    expect(resultado.error).toContain("pollera");
    expect(resultado.error).toContain("26");
    expect(resultado.error).toContain("Disponible: 0");
    expect(resultado.error).toContain("Requerido: 1");
    expect(await prisma.branchMovement.count({ where: { reference } })).toBe(0);
    expect(await stockSucursal(origenId, prendaId)).toBe(7);
  });

  it("EXIT por combinación descuenta el talle y exige que alcance", async () => {
    const { adjustBranchStockBatch } = await import("@/app/actions/inventory");

    const ok = await adjustBranchStockBatch({
      branchId: origenId,
      movementType: "EXIT",
      items: [{ productId: prendaId, quantity: 1, talle: "24", variante: "Rojo" }],
      performedBy: ACTOR_COMBO,
    });
    expect(ok.success).toBe(true);
    expect(await combinacion("24", "Rojo")).toBe(2);
    expect(await stockSucursal(origenId, prendaId)).toBe(6);

    const deMas = await adjustBranchStockBatch({
      branchId: origenId,
      movementType: "EXIT",
      items: [{ productId: prendaId, quantity: 5, talle: "24", variante: "Rojo" }],
      performedBy: ACTOR_COMBO,
    });
    expect(deMas.success).toBe(false);
    if (deMas.success) return;
    expect(deMas.error).toContain("pollera");
    expect(deMas.error).toContain("Disponible: 2");
    expect(deMas.error).toContain("Requerido: 5");
    // No cambia nada: ni la combinación ni el total de la sucursal.
    expect(await combinacion("24", "Rojo")).toBe(2);
    expect(await stockSucursal(origenId, prendaId)).toBe(6);

    // La misma cantidad peor combinación: «24» existe, pero sin variante no.
    const sinVariante = await adjustBranchStockBatch({
      branchId: origenId,
      movementType: "EXIT",
      items: [{ productId: prendaId, quantity: 1, talle: "24" }],
      performedBy: ACTOR_COMBO,
    });
    expect(sinVariante.success).toBe(false);
  });

  it("una prenda con talles exige la combinación al mover stock", async () => {
    const { adjustBranchStockBatch } = await import("@/app/actions/inventory");

    const resultado = await adjustBranchStockBatch({
      branchId: origenId,
      movementType: "EXIT",
      items: [{ productId: prendaId, quantity: 1 }],
      performedBy: ACTOR_COMBO,
    });

    expect(resultado.success).toBe(false);
    if (resultado.success) return;
    expect(resultado.error).toContain("combinación");
    expect(resultado.error).toContain("pollera");
    expect(await stockSucursal(origenId, prendaId)).toBe(6);
  });

  it("el traslado por combinación mueve la unidad sin cambiar el total por combinación", async () => {
    const { moveStockBatchBetweenBranches } = await import("@/app/actions/inventory");

    const resultado = await moveStockBatchBetweenBranches({
      sourceBranchId: origenId,
      destBranchId: destinoId,
      items: [{ productId: prendaId, quantity: 2, talle: "20" }],
      performedBy: ACTOR_COMBO,
    });
    expect(resultado.success).toBe(true);
    if (!resultado.success) return;

    const { reference } = resultado.data as { reference: string };
    expect(await stockSucursal(origenId, prendaId)).toBe(4);
    expect(await stockSucursal(destinoId, prendaId)).toBe(2);
    // S3: las unidades de la combinación son las mismas, en otra sucursal.
    expect(await combinacion("20")).toBe(4);

    const filas = await prisma.branchMovement.findMany({ where: { reference } });
    expect(filas).toHaveLength(2);
    expect(filas.every((fila) => fila.talle === "20" && fila.variante === null)).toBe(true);

    const sinCombinacion = await moveStockBatchBetweenBranches({
      sourceBranchId: origenId,
      destBranchId: destinoId,
      items: [{ productId: prendaId, quantity: 1 }],
      performedBy: ACTOR_COMBO,
    });
    expect(sinCombinacion.success).toBe(false);
    if (sinCombinacion.success) return;
    expect(sinCombinacion.error).toContain("combinación");
  });

  it("la venta por combinación descuenta ese talle y la pide siempre", async () => {
    const { registerSale } = await import("@/app/actions/sale");

    const sinCombinacion = await registerSale({
      branchId: origenId,
      items: [{ productId: prendaId, price: 1000, quantity: 1 }],
      paymentMethod: "EFECTIVO",
    });
    expect(sinCombinacion.success).toBe(false);
    if (sinCombinacion.success) return;
    expect(sinCombinacion.error).toContain("combinación");
    expect(await stockSucursal(origenId, prendaId)).toBe(4);

    const venta = await registerSale({
      branchId: origenId,
      items: [{ productId: prendaId, price: 1000, quantity: 1, talle: "20" }],
      paymentMethod: "EFECTIVO",
      performedBy: ACTOR_COMBO,
    });
    expect(venta.success).toBe(true);
    expect(await combinacion("20")).toBe(3);
    expect(await stockSucursal(origenId, prendaId)).toBe(3);

    // La combinación queda escrita en el ítem de la venta y en su movimiento EXIT.
    if (!venta.success) return;
    const saleId = (venta.data as { sale: { id: number } }).sale.id;
    expect(
      await prisma.saleItem.findFirst({
        where: { saleId },
        select: { talle: true, variante: true },
      })
    ).toEqual({ talle: "20", variante: null });
    expect(
      await prisma.branchMovement.findFirst({
        where: { productId: prendaId, reference: `SALE-${saleId}` },
        select: { movementType: true, talle: true, variante: true },
      })
    ).toEqual({ movementType: "EXIT", talle: "20", variante: null });

    const deMas = await registerSale({
      branchId: origenId,
      items: [{ productId: prendaId, price: 1000, quantity: 4, talle: "20" }],
      paymentMethod: "EFECTIVO",
    });
    expect(deMas.success).toBe(false);
    if (deMas.success) return;
    expect(deMas.error).toContain("Disponible: 3");
    expect(deMas.error).toContain("Requerido: 4");
    expect(await combinacion("20")).toBe(3);

    // Con variante: la combinación viaja igual al ítem y al stock.
    const conVariante = await registerSale({
      branchId: origenId,
      items: [{ productId: prendaId, price: 1000, quantity: 1, talle: "24", variante: "Rojo" }],
      paymentMethod: "EFECTIVO",
    });
    expect(conVariante.success).toBe(true);
    if (!conVariante.success) return;
    const saleVariante = (conVariante.data as { sale: { id: number } }).sale.id;
    expect(
      await prisma.saleItem.findFirst({
        where: { saleId: saleVariante },
        select: { talle: true, variante: true },
      })
    ).toEqual({ talle: "24", variante: "Rojo" });
    expect(await combinacion("24", "Rojo")).toBe(1);
  });

  it("un producto sin talles se mueve y se vende como antes", async () => {
    const { adjustBranchStockBatch } = await import("@/app/actions/inventory");
    const { registerSale } = await import("@/app/actions/sale");

    const salida = await adjustBranchStockBatch({
      branchId: origenId,
      movementType: "EXIT",
      items: [{ productId: simpleId, quantity: 2 }],
      performedBy: ACTOR_COMBO,
    });
    expect(salida.success).toBe(true);
    expect(await stockSucursal(origenId, simpleId)).toBe(8);

    const movimiento = await prisma.branchMovement.findFirst({
      where: { productId: simpleId, performedBy: ACTOR_COMBO },
    });
    expect(movimiento).toMatchObject({ movementType: "EXIT", quantity: 2, talle: null, variante: null });

    const venta = await registerSale({
      branchId: origenId,
      items: [{ productId: simpleId, price: 500, quantity: 1 }],
      paymentMethod: "EFECTIVO",
    });
    expect(venta.success).toBe(true);
    expect(await stockSucursal(origenId, simpleId)).toBe(7);
  });
});
