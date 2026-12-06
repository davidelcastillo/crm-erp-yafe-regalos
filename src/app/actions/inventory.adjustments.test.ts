/** @jest-environment node */

/**
 * Integración contra la base local: entrada/salida de stock por lote en una
 * sucursal — la forma auditable de corregir stock (S13 del usuario: «agregar/
 * quitar stock de N productos en una X sucursal»).
 *
 * Es hermana de `moveStockBatchBetweenBranches` (que mueve entre dos
 * sucursales): acá la sucursal es una sola y el sentido lo da `movementType`.
 * Cada línea deja su `BranchMovement` `ENTRY`/`EXIT`.
 *
 * Los tests que escriben datos corren con `npm run test:local-db`.
 */
import { prisma } from '@/lib/prisma'
import { adjustBranchStockBatch, moveStockBatchBetweenBranches } from './inventory'

jest.setTimeout(30000)

const sufijo = Math.floor(1000 + Math.random() * 9000)
const ACTOR = `qa-ajuste-${sufijo}@local`

let branchId = 0
let otraBranchId = 0
let branchInactivaId = 0
let productId = 0
let productoSinFilaId = 0
const movementsIds: number[] = []

const stock = async (branch: number, product: number) => {
  const fila = await prisma.branchInventory.findFirst({
    where: { branchId: branch, productId: product },
    select: { stock: true },
  })
  return fila?.stock ?? null
}

const movimientos = async (reference: string) =>
  prisma.branchMovement.findMany({ where: { reference } })

describe('adjustBranchStockBatch (integración, base local)', () => {
  beforeAll(async () => {
    const [branch, otra, inactiva] = await Promise.all([
      prisma.branch.create({
        data: {
          name: `QA ajuste ${sufijo}`,
          code: `QA${sufijo}`,
          authUserId: `qa-ajuste-${sufijo}`,
        },
      }),
      prisma.branch.create({
        data: {
          name: `QA ajuste otra ${sufijo}`,
          code: `QB2${sufijo}`,
          authUserId: `qa-ajuste-otra-${sufijo}`,
        },
      }),
      prisma.branch.create({
        data: {
          name: `QA ajuste inactiva ${sufijo}`,
          code: `QC2${sufijo}`,
          authUserId: `qa-ajuste-inactiva-${sufijo}`,
          isActive: false,
        },
      }),
    ])
    branchId = branch.id
    otraBranchId = otra.id
    branchInactivaId = inactiva.id

    const [producto, sinFila] = await Promise.all([
      prisma.product.create({
        data: { name: `QA ajuste ${sufijo}`, code: `QD${sufijo}`, price: 10 },
      }),
      prisma.product.create({
        data: { name: `QA ajuste nuevo ${sufijo}`, code: `QE${sufijo}`, price: 10 },
      }),
    ])
    productId = producto.id
    productoSinFilaId = sinFila.id

    await Promise.all([
      prisma.branchInventory.create({ data: { branchId, productId, stock: 5 } }),
      prisma.branchInventory.create({ data: { branchId: otraBranchId, productId, stock: 9 } }),
    ])
  })

  afterAll(async () => {
    await prisma.branchMovement.deleteMany({ where: { id: { in: movementsIds } } })
    await prisma.branchInventory.deleteMany({
      where: { branchId: { in: [branchId, otraBranchId] } },
    })
    await prisma.product.deleteMany({ where: { id: { in: [productId, productoSinFilaId] } } })
    await prisma.branch.deleteMany({
      where: { id: { in: [branchId, otraBranchId, branchInactivaId] } },
    })
    await prisma.$disconnect()
  })

  it('ENTRY suma al stock existente y crea la fila del producto que no la tenía', async () => {
    const reference = `Conteo ${sufijo}`
    const resultado = await adjustBranchStockBatch({
      branchId,
      movementType: 'ENTRY',
      items: [
        { productId, quantity: 4 },
        { productId: productoSinFilaId, quantity: 7 },
      ],
      reference,
      performedBy: ACTOR,
    })

    expect(resultado.success).toBe(true)
    expect(resultado.data).toMatchObject({
      receipt: {
        movementType: 'ENTRY',
        // S2: con la sucursal y el producto del comprobante se piden las etiquetas.
        branchId,
        branchName: `QA ajuste ${sufijo}`,
        branchCode: `QA${sufijo}`,
        reference,
        date: expect.any(String),
        rows: [
          { productId, code: `QD${sufijo}`, name: `QA ajuste ${sufijo}`, quantity: 4, stock: 9, price: 10 },
          { productId: productoSinFilaId, code: `QE${sufijo}`, name: `QA ajuste nuevo ${sufijo}`, quantity: 7, stock: 7, price: 10 },
        ],
      },
    })
    expect(await stock(branchId, productId)).toBe(9)
    expect(await stock(branchId, productoSinFilaId)).toBe(7)
    // La otra sucursal no se toca.
    expect(await stock(otraBranchId, productId)).toBe(9)

    const filas = await movimientos(reference)
    movementsIds.push(...filas.map((m) => m.id))
    expect(filas).toHaveLength(2)
    expect(filas.map((m) => m.movementType)).toEqual(['ENTRY', 'ENTRY'])
    expect(filas.reduce((acc, m) => acc + m.quantity, 0)).toBe(11)
    expect(filas.every((m) => m.branchId === branchId && m.performedBy === ACTOR)).toBe(true)
  })

  it('EXIT resta del stock y deja su movimiento', async () => {
    const reference = `Salida ${sufijo}`
    const resultado = await adjustBranchStockBatch({
      branchId,
      movementType: 'EXIT',
      items: [{ productId, quantity: 3 }],
      reference,
      performedBy: ACTOR,
    })

    expect(resultado.success).toBe(true)
    expect(await stock(branchId, productId)).toBe(6)
    expect(resultado.data).toMatchObject({
      receipt: {
        movementType: 'EXIT', reference, branchId,
        rows: [{ productId, code: `QD${sufijo}`, quantity: 3, stock: 6, price: 10 }],
      },
    })

    const filas = await movimientos(reference)
    movementsIds.push(...filas.map((m) => m.id))
    expect(filas).toHaveLength(1)
    expect(filas[0]).toMatchObject({ movementType: 'EXIT', quantity: 3, branchId })
  })

  it('EXIT rechaza si no alcanza el stock y no cambia nada', async () => {
    const reference = `Salida fallida ${sufijo}`
    const resultado = await adjustBranchStockBatch({
      branchId,
      movementType: 'EXIT',
      items: [{ productId, quantity: 999 }],
      reference,
      performedBy: ACTOR,
    })

    expect(resultado.success).toBe(false)
    expect(resultado.error).toContain('Stock insuficiente')
    expect(await stock(branchId, productId)).toBe(6)
    expect(await movimientos(reference)).toHaveLength(0)
  })

  it('rechaza una sucursal inactiva', async () => {
    const resultado = await adjustBranchStockBatch({
      branchId: branchInactivaId,
      movementType: 'ENTRY',
      items: [{ productId, quantity: 1 }],
      performedBy: ACTOR,
    })

    expect(resultado.success).toBe(false)
    expect(resultado.error).toContain('inactiva')
    expect(await stock(branchInactivaId, productId)).toBeNull()
  })

  it('rechaza un lote vacío o con cantidades inválidas', async () => {
    const vacio = await adjustBranchStockBatch({
      branchId,
      movementType: 'ENTRY',
      items: [],
      performedBy: ACTOR,
    })
    expect(vacio.success).toBe(false)

    const cantidadCero = await adjustBranchStockBatch({
      branchId,
      movementType: 'EXIT',
      items: [{ productId, quantity: 0 }],
      performedBy: ACTOR,
    })
    expect(cantidadCero.success).toBe(false)

    const tipoInvalido = await adjustBranchStockBatch({
      branchId,
      movementType: 'TRANSFER_IN',
      items: [{ productId, quantity: 1 }],
      performedBy: ACTOR,
    })
    expect(tipoInvalido.success).toBe(false)
  })
})

// ===========================================================================
// Traslado por lote contra la base real: el mismo defecto del egreso de 31
// («se rompe la salida cuando fueron 31 productos»). El traslado hacía 2
// lecturas + 4 escrituras por ítem dentro de una transacción sin presupuesto
// explícito: ~6 viajes por producto agotan los 5 s de Prisma contra el pooler
// remoto (P2028). Con la base local no hay timeout, así que lo que se mide son
// los viajes que la acción hace de verdad: se envuelve el `tx` de Prisma para
// contar cada método invocado.
// ===========================================================================

/** Envuelve el `tx` real (base real) para contar cada método que la acción llama. */
const observar = (objetivo: object, prefijo: string, cuenta: Map<string, number>): object =>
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
        return observar(valor, `${prefijo}${String(prop)}.`, cuenta)
      }
      return valor
    },
  })

/** Corre la acción contando viajes: la transacción sigue siendo la de Prisma. */
const contandoViajes = async <T>(
  ejecutar: () => Promise<T>
): Promise<{ resultado: T; cuenta: Map<string, number> }> => {
  const cuenta = new Map<string, number>()
  const original = prisma.$transaction.bind(prisma) as (...args: unknown[]) => Promise<unknown>
  const espia = jest.spyOn(prisma, '$transaction').mockImplementation(((
    callback: unknown,
    opciones: unknown
  ) => {
    if (typeof callback !== 'function') return original(callback, opciones)
    return original((tx: object) => callback(observar(tx, '', cuenta)), opciones)
  }) as never)
  try {
    return { resultado: await ejecutar(), cuenta }
  } finally {
    espia.mockRestore()
  }
}

describe('moveStockBatchBetweenBranches (integración, base local)', () => {
  const ACTOR_TRASLADO = `qa-traslado-${sufijo}@local`
  const productos: Array<{ id: number; name: string }> = []
  let origenId = 0
  let destinoId = 0

  const items = () => productos.map((p) => ({ productId: p.id, quantity: 2 }))
  const stockEn = async (branchId: number) =>
    prisma.branchInventory.findMany({ where: { branchId }, select: { productId: true, stock: true } })

  beforeAll(async () => {
    const [origen, destino] = await Promise.all([
      prisma.branch.create({
        data: {
          name: `QA traslado origen ${sufijo}`,
          code: `QT${sufijo}`,
          authUserId: `qa-traslado-origen-${sufijo}`,
        },
      }),
      prisma.branch.create({
        data: {
          name: `QA traslado destino ${sufijo}`,
          code: `QU${sufijo}`,
          authUserId: `qa-traslado-destino-${sufijo}`,
        },
      }),
    ])
    origenId = origen.id
    destinoId = destino.id

    const creados = await prisma.product.createManyAndReturn({
      data: Array.from({ length: 31 }, (_, i) => ({
        name: `QA traslado ${sufijo} ${i}`,
        code: `QV${sufijo}${i}`,
        price: 10,
      })),
      select: { id: true, name: true },
    })
    productos.push(...creados)

    await prisma.branchInventory.createMany({
      data: productos.map((p) => ({ branchId: origenId, productId: p.id, stock: 10 })),
    })
  })

  afterAll(async () => {
    await prisma.branchMovement.deleteMany({ where: { performedBy: ACTOR_TRASLADO } })
    await prisma.branchInventory.deleteMany({
      where: { branchId: { in: [origenId, destinoId] } },
    })
    await prisma.product.deleteMany({ where: { id: { in: productos.map((p) => p.id) } } })
    await prisma.branch.deleteMany({ where: { id: { in: [origenId, destinoId] } } })
    await prisma.$disconnect()
  })

  it('mueve 31 productos en una sentencia por lado', async () => {
    const { resultado, cuenta } = await contandoViajes(() =>
      moveStockBatchBetweenBranches({
        sourceBranchId: origenId,
        destBranchId: destinoId,
        items: items(),
        performedBy: ACTOR_TRASLADO,
      })
    )

    expect(resultado.success).toBe(true)
    if (!resultado.success) return

    // El defecto: un upsert de origen + uno de destino + 2 altas por producto.
    expect(cuenta.get('branchInventory.upsert') ?? 0).toBe(0)
    expect(cuenta.get('branchMovement.create') ?? 0).toBe(0)
    // Una sentencia por lado: descuento del origen y alta/suma en el destino.
    expect(cuenta.get('$executeRaw') ?? 0).toBe(2)
    expect(cuenta.get('branchMovement.createMany') ?? 0).toBe(1)

    const receipt = (
      resultado.data as {
        receipt: {
          reference: string
          rows: Array<{ productId: number; quantity: number; stock: number; sourceStock: number }>
        }
      }
    ).receipt
    expect(receipt.rows).toHaveLength(31)
    expect(receipt.rows.every((row) => row.quantity === 2 && row.stock === 2 && row.sourceStock === 8)).toBe(
      true
    )

    // La base real quedó como dice el comprobante, en las dos sucursales.
    const [origen, destino] = await Promise.all([stockEn(origenId), stockEn(destinoId)])
    expect(origen).toHaveLength(31)
    expect(origen.every((fila) => fila.stock === 8)).toBe(true)
    expect(destino).toHaveLength(31)
    expect(destino.every((fila) => fila.stock === 2)).toBe(true)

    // 2 movimientos por ítem, todos con la misma referencia del comprobante.
    const filas = await prisma.branchMovement.findMany({ where: { reference: receipt.reference } })
    expect(filas).toHaveLength(62)
    expect(filas.filter((m) => m.movementType === 'TRANSFER_OUT' && m.branchId === origenId)).toHaveLength(31)
    expect(filas.filter((m) => m.movementType === 'TRANSFER_IN' && m.branchId === destinoId)).toHaveLength(31)
  })

  it('nombra el producto cuando no alcanza el origen y no escribe nada', async () => {
    const sinStock = productos[7]
    await prisma.branchInventory.update({
      where: { branchId_productId: { branchId: origenId, productId: sinStock.id } },
      data: { stock: 1 },
    })
    const movimientosPrevios = await prisma.branchMovement.count({
      where: { performedBy: ACTOR_TRASLADO },
    })
    const stockPrevio = await stockEn(origenId)

    const { resultado, cuenta } = await contandoViajes(() =>
      moveStockBatchBetweenBranches({
        sourceBranchId: origenId,
        destBranchId: destinoId,
        items: items(),
        performedBy: ACTOR_TRASLADO,
      })
    )

    expect(resultado.success).toBe(false)
    if (resultado.success) return
    expect(resultado.error).toContain('Stock insuficiente en origen')
    expect(resultado.error).toContain(sinStock.name)
    expect(resultado.error).toContain('Disponible: 1, Requerido: 2')

    // Rollback total: ninguna de las dos sentencias del lote ni movimientos.
    expect(cuenta.get('$executeRaw') ?? 0).toBe(0)
    expect(cuenta.get('branchMovement.createMany') ?? 0).toBe(0)
    expect(
      await prisma.branchMovement.count({ where: { performedBy: ACTOR_TRASLADO } })
    ).toBe(movimientosPrevios)
    // Y el stock de origen quedó igual al que había antes del intento.
    const porProducto = (filas: Array<{ productId: number; stock: number }>) =>
      new Map(filas.map((fila) => [fila.productId, fila.stock]))
    expect(porProducto(await stockEn(origenId))).toEqual(porProducto(stockPrevio))
  })
})
