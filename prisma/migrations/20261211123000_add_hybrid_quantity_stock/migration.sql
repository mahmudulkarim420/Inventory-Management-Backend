-- DropIndex
DROP INDEX IF EXISTS "SaleItem_inventoryItemId_key";

-- AlterTable
ALTER TABLE "InventoryItem" ADD COLUMN     "isSerialized" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "quantity" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "SaleItem" ADD COLUMN     "quantity" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SaleItem_saleId_idx" ON "SaleItem"("saleId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "SaleItem_inventoryItemId_idx" ON "SaleItem"("inventoryItemId");
