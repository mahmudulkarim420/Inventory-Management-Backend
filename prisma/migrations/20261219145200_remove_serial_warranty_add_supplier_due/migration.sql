-- DropIndex
DROP INDEX IF EXISTS "InventoryItem_serialNumber_idx";

-- DropIndex
DROP INDEX IF EXISTS "InventoryItem_serialNumber_key";

-- AlterTable
ALTER TABLE "InventoryItem" DROP COLUMN IF EXISTS "isSerialized",
DROP COLUMN IF EXISTS "serialNumber",
DROP COLUMN IF EXISTS "warrantyDays";

-- AlterTable
ALTER TABLE "Purchase" ADD COLUMN "dueAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "paidAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "status" "SaleStatus" NOT NULL DEFAULT 'UNPAID';

-- Backfill any pre-existing purchases as fully due if unpaid
UPDATE "Purchase" SET "dueAmount" = "totalAmount" WHERE "dueAmount" = 0 AND "paidAmount" = 0;

-- CreateTable
CREATE TABLE "SupplierPayment" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "paymentMethod" "PaymentMethod" NOT NULL DEFAULT 'CASH',
    "paymentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplierPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupplierPayment_supplierId_paymentDate_idx" ON "SupplierPayment"("supplierId", "paymentDate");

-- CreateIndex
CREATE INDEX "SupplierPayment_purchaseId_idx" ON "SupplierPayment"("purchaseId");

-- CreateIndex
CREATE INDEX "Purchase_dueAmount_idx" ON "Purchase"("dueAmount");

-- AddForeignKey
ALTER TABLE "SupplierPayment" ADD CONSTRAINT "SupplierPayment_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierPayment" ADD CONSTRAINT "SupplierPayment_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "Purchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
