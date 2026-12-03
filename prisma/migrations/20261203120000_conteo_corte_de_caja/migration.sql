-- Agrega el conteo declarado y la explicación de diferencia al cierre de turno de caja (RF-113).
ALTER TABLE "cash_shifts"
  ADD COLUMN "counted_cash" DECIMAL(10, 2),
  ADD COLUMN "difference_note" TEXT;
