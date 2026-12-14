/** @jest-environment node */

/**
 * Integración contra la base local: registrar una venta tiene que dejar su
 * movimiento en el libro de la sucursal, como ya hace la compra con `ENTRY`.
 *
 * Hallazgo de T10.1: las ventas bajaban `BranchInventory` pero **no** escribían
 * `BranchMovement`, así que el historial del producto quedaba sin ellas en el
 * lado de las sucursales y el libro no servía para auditar stock.
 *
 * Los tests que escriben datos corren con `npm run test:local-db`.
 */
import { prisma } from '@/lib/prisma'
import { registerSale } from './sale'

jest.setTimeout(30000)

const sufijo = Math.floor(1000 + Math.random() * 9000)
const ACTOR = `qa-venta-${sufijo}@local`
const STOCK_INICIAL = 10
const CANTIDAD = 3

let branchId = 0
let productId = 0
const salesIds: number[] = []
const movementsIds: number[] = []

describe('registerSale deja su movimiento de sucursal (integración, base local)', () => {
  beforeAll(async () => {
    const branch = await prisma.branch.create({
      data: {
        name: `QA venta mov ${sufijo}`,
        code: `QV${sufijo}`,
        // authUserId no nulo: `branchAdminService.test.ts` cuenta las sucursales sin
        // authUserId de toda la base y falla si otra suite crea una en paralelo.
        authUserId: `qa-venta-mov-${sufijo}`,
      },
    })
    branchId = branch.id

    const product = await prisma.product.create({
      data: { name: `QA venta mov ${sufijo}`, code: `QW${sufijo}`, price: 10 },
    })
    productId = product.id

    await prisma.branchInventory.create({
      data: { branchId, productId, stock: STOCK_INICIAL },
    })
  })

  afterAll(async () => {
    await prisma.branchMovement.deleteMany({ where: { id: { in: movementsIds } } })
    await prisma.saleItem.deleteMany({ where: { saleId: { in: salesIds } } })
    await prisma.sale.deleteMany({ where: { id: { in: salesIds } } })
    await prisma.branchInventory.deleteMany({ where: { branchId, productId } })
    await prisma.product.deleteMany({ where: { id: productId } })
    await prisma.branch.deleteMany({ where: { id: branchId } })
    await prisma.$disconnect()
  })

  it('escribe el EXIT de la venta, con la sucursal, la cantidad y la referencia', async () => {
    const resultado = await registerSale({
      branchId,
      items: [{ productId, price: 10, quantity: CANTIDAD }],
      paymentMethod: 'EFECTIVO',
      performedBy: ACTOR,
    })

    expect(resultado.success).toBe(true)
    const saleId = (resultado.data as { sale: { id: number } }).sale.id
    salesIds.push(saleId)

    const movimientos = await prisma.branchMovement.findMany({
      where: { productId, reference: `SALE-${saleId}` },
    })
    movementsIds.push(...movimientos.map((m) => m.id))

    expect(movimientos).toHaveLength(1)
    expect(movimientos[0]).toMatchObject({
      branchId,
      movementType: 'EXIT',
      quantity: CANTIDAD,
      performedBy: ACTOR,
    })

    // El stock sigue bajando como antes.
    const inventario = await prisma.branchInventory.findFirst({
      where: { branchId, productId },
      select: { stock: true },
    })
    expect(inventario?.stock).toBe(STOCK_INICIAL - CANTIDAD)
  })

  it('sin actor no inventa el movimiento: la venta se registra igual', async () => {
    const resultado = await registerSale({
      branchId,
      items: [{ productId, price: 10, quantity: 1 }],
      paymentMethod: 'EFECTIVO',
    })

    expect(resultado.success).toBe(true)
    const saleId = (resultado.data as { sale: { id: number } }).sale.id
    salesIds.push(saleId)

    const movimientos = await prisma.branchMovement.findMany({
      where: { productId, reference: `SALE-${saleId}` },
    })

    expect(movimientos).toHaveLength(0)
  })
})

// ===========================================================================
// Venta de ~30 ítems con prendas con talles (T5, S4). Producción: la transacción
// interactiva de `registerSale` venció a los 5 s (P2028 / «Transaction not found»)
// porque hacía un viaje por ítem (lock, `updateMany` de BranchInventory y, en
// las prendas, de PrendaTalle). Acá se cuenta cada método que la transacción
// llama contra la base real y se exige presupuesto explícito.
// ===========================================================================

/** Envuelve el `tx` real para contar cada método invocado (sin mockear SQL). */
const observarTx = (objetivo: object, prefijo: string, cuenta: Map<string, number>): object =>
  new Proxy(objetivo, {
    get(destino, prop) {
      const valor = Reflect.get(destino, prop) as unknown
      if (typeof valor === 'function') {
        return (...args: unknown[]) => {
          const clave = `${prefijo}${String(prop)}`
          cuenta.set(clave, (cuenta.get(clave) ?? 0) + 1)
          return valor.apply(destino, args)
        }
      }
      if (valor && typeof valor === 'object') {
        return observarTx(valor, `${prefijo}${String(prop)}.`, cuenta)
      }
      return valor
    },
  })

/** Corre la acción contando viajes y devuelve el presupuesto pedido a `$transaction`. */
const registrandoVenta = async <T>(ejecutar: () => Promise<T>) => {
  const cuenta = new Map<string, number>()
  let opciones: { timeout?: number; maxWait?: number } | undefined
  const original = prisma.$transaction.bind(prisma) as (...args: unknown[]) => Promise<unknown>
  const espia = jest.spyOn(prisma, '$transaction').mockImplementation(((
    callback: unknown,
    opcionesTx: unknown
  ) => {
    opciones = opcionesTx as typeof opciones
    if (typeof callback !== 'function') return original(callback, opcionesTx)
    return original((tx: object) => callback(observarTx(tx, '', cuenta)), opcionesTx)
  }) as never)
  try {
    const resultado = await ejecutar()
    return { resultado, cuenta, opciones }
  } finally {
    espia.mockRestore()
  }
}

describe('registerSale con 30 ítems y prendas con talles (integración, base local)', () => {
  const ACTOR_30 = `qa-venta30-${sufijo}@local`
  const TOTAL = 30
  const productos: Array<{ id: number; name: string; conTalles: boolean }> = []
  let sucursal30 = 0
  let categoria30 = 0
  let condicion30 = 0

  const items = () =>
    productos.map((p) => ({
      productId: p.id,
      price: 10,
      quantity: 1,
      ...(p.conTalles ? { talle: '20' } : {}),
    }))

  const stockEn = async () =>
    new Map(
      (
        await prisma.branchInventory.findMany({
          where: { branchId: sucursal30 },
          select: { productId: true, stock: true },
        })
      ).map((fila) => [fila.productId, fila.stock])
    )

  beforeAll(async () => {
    const branch = await prisma.branch.create({
      data: {
        name: `QA venta 30 ${sufijo}`,
        code: `QZ${sufijo}`,
        authUserId: `qa-venta-30-${sufijo}`,
      },
    })
    sucursal30 = branch.id
    categoria30 = (
      await prisma.categoriaPrenda.create({ data: { name: `QA venta 30 cat ${sufijo}`, codePrefix: 'QJ' } })
    ).id
    condicion30 = (await prisma.condicionPrenda.create({ data: { name: `QA venta 30 cond ${sufijo}` } })).id

    const creados = await prisma.product.createManyAndReturn({
      data: Array.from({ length: TOTAL }, (_, i) => ({
        name: `QA venta 30 ${sufijo} ${i}`,
        code: `QX${sufijo}${i}`,
        price: 10,
      })),
      select: { id: true, name: true },
    })
    // Un de cada tres productos es prenda con talles (10 de 30).
    productos.push(...creados.map((p, i) => ({ ...p, conTalles: i % 3 === 0 })))

    await prisma.branchInventory.createMany({
      data: productos.map((p) => ({ branchId: sucursal30, productId: p.id, stock: 5 })),
    })
    for (const prenda of productos.filter((p) => p.conTalles)) {
      await prisma.prendaDetalle.create({
        data: {
          productId: prenda.id,
          esUnica: false,
          categoriaId: categoria30,
          condicionId: condicion30,
          costo: 1,
        },
      })
      await prisma.prendaTalle.createMany({
        data: [
          { productId: prenda.id, talle: '20', variante: '', cantidad: 3 },
          { productId: prenda.id, talle: '24', variante: 'Rojo', cantidad: 2 },
        ],
      })
    }
  })

  afterAll(async () => {
    const productIds = productos.map((p) => p.id)
    await prisma.branchMovement.deleteMany({ where: { branchId: sucursal30 } })
    await prisma.saleItem.deleteMany({ where: { sale: { branchId: sucursal30 } } })
    await prisma.sale.deleteMany({ where: { branchId: sucursal30 } })
    await prisma.branchInventory.deleteMany({ where: { branchId: sucursal30 } })
    await prisma.prendaTalle.deleteMany({ where: { productId: { in: productIds } } })
    await prisma.prendaDetalle.deleteMany({ where: { productId: { in: productIds } } })
    await prisma.product.deleteMany({ where: { id: { in: productIds } } })
    await prisma.categoriaPrenda.deleteMany({ where: { id: categoria30 } })
    await prisma.condicionPrenda.deleteMany({ where: { id: condicion30 } })
    await prisma.branch.deleteMany({ where: { id: sucursal30 } })
  })

  it('vende 30 ítems con presupuesto explícito y sin un viaje de stock por ítem', async () => {
    const { resultado, cuenta, opciones } = await registrandoVenta(() =>
      registerSale({
        branchId: sucursal30,
        items: items(),
        paymentMethod: 'EFECTIVO',
        performedBy: ACTOR_30,
      })
    )

    // Defecto de producción: la transacción corría con el default de 5 s.
    expect(opciones?.timeout ?? 0).toBeGreaterThan(5_000)
    expect(opciones?.maxWait ?? 0).toBeGreaterThan(0)

    expect(resultado.success).toBe(true)
    if (!resultado.success) return

    // Un `updateMany` por ítem (BranchInventory) y uno por combinación
    // (PrendaTalle) es el viaje que se pasaba del presupuesto: ya no aparecen.
    expect(cuenta.get('branchInventory.updateMany') ?? 0).toBe(0)
    expect(cuenta.get('prendaTalle.updateMany') ?? 0).toBe(0)
    // El descuento va en sentencias por lote (BranchInventory y PrendaTalle).
    expect(cuenta.get('$executeRaw') ?? 0).toBeLessThanOrEqual(2)

    // Stock: cada producto baja 1; la combinación vendida baja en PrendaTalle.
    const stock = await stockEn()
    expect(productos.every((p) => stock.get(p.id) === 4)).toBe(true)
    const combinacion = await prisma.prendaTalle.findUnique({
      where: { productId_talle_variante: { productId: productos[0].id, talle: '20', variante: '' } },
      select: { cantidad: true },
    })
    expect(combinacion?.cantidad).toBe(2)

    const saleId = (resultado.data as { sale: { id: number } }).sale.id
    const movimientos = await prisma.branchMovement.findMany({
      where: { reference: `SALE-${saleId}` },
    })
    expect(movimientos).toHaveLength(TOTAL)
    expect(movimientos.every((m) => m.movementType === 'EXIT' && m.performedBy === ACTOR_30)).toBe(true)
  })

  it('una combinación insuficiente en la venta grande se rechaza nombrándola y no escribe nada', async () => {
    const prenda = productos[3] // cualquiera con talles: índice 0,3,6… son prendas
    expect(prenda.conTalles).toBe(true)
    const stockPrevio = await stockEn()
    const cantidadPrevia = await prisma.prendaTalle.findUnique({
      where: { productId_talle_variante: { productId: prenda.id, talle: '24', variante: 'Rojo' } },
      select: { cantidad: true },
    })
    const ventasPrevias = await prisma.sale.count({ where: { branchId: sucursal30 } })

    const pedido = items().map((item) =>
      item.productId === prenda.id ? { ...item, talle: '24', variante: 'Rojo', quantity: 3 } : item
    )
    const resultado = await registerSale({
      branchId: sucursal30,
      items: pedido,
      paymentMethod: 'EFECTIVO',
      performedBy: ACTOR_30,
    })

    expect(resultado.success).toBe(false)
    if (resultado.success) return
    expect(resultado.error).toContain('combinación')
    expect(resultado.error).toContain('24 / Rojo')
    expect(resultado.error).toContain(prenda.name)
    expect(resultado.error).toContain('Disponible: 2, Requerido: 3')

    // Rollback total: ni stock, ni combinación, ni venta nueva.
    expect(await stockEn()).toEqual(stockPrevio)
    expect(
      (await prisma.prendaTalle.findUnique({
        where: { productId_talle_variante: { productId: prenda.id, talle: '24', variante: 'Rojo' } },
        select: { cantidad: true },
      }))?.cantidad
    ).toBe(cantidadPrevia?.cantidad)
    expect(await prisma.sale.count({ where: { branchId: sucursal30 } })).toBe(ventasPrevias)
  })
})
