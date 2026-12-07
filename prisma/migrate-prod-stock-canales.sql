-- Migración de producción: canales de venta + combinación (talle/variante) en ventas y movimientos.
-- Idempotente: se puede correr dos veces sin efecto.
-- Aplicar en el SQL Editor de Supabase ANTES de desplegar el código nuevo:
-- sin las columnas, la app falla al registrar ventas y movimientos.

-- 1. Canales de venta (la tabla ya existe; en producción está vacía).
INSERT INTO "CanalVenta" ("name")
VALUES ('Local'), ('WhatsApp'), ('Instagram'), ('TikTok')
ON CONFLICT ("name") DO NOTHING;

UPDATE "CanalVenta" SET "active" = true
WHERE "name" IN ('Local', 'WhatsApp', 'Instagram', 'TikTok');

-- 2. Combinación vendida: la venta guarda qué talle y variante salió.
ALTER TABLE "SaleItem" ADD COLUMN IF NOT EXISTS "talle" TEXT;
ALTER TABLE "SaleItem" ADD COLUMN IF NOT EXISTS "variante" TEXT;

-- 3. Combinación movida: entrada/salida y traslado la registran.
ALTER TABLE "BranchMovement" ADD COLUMN IF NOT EXISTS "talle" TEXT;
ALTER TABLE "BranchMovement" ADD COLUMN IF NOT EXISTS "variante" TEXT;
