-- CreateEnum
CREATE TYPE "UnitType" AS ENUM ('PCS', 'KG');

-- AlterTable
ALTER TABLE "InventoryItem" ADD COLUMN     "unit" "UnitType" NOT NULL DEFAULT 'PCS',
ALTER COLUMN "quantity" SET DEFAULT 1,
ALTER COLUMN "quantity" SET DATA TYPE DECIMAL(10,3);

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "unit" "UnitType" NOT NULL DEFAULT 'PCS';

-- AlterTable
ALTER TABLE "SaleItem" ADD COLUMN     "unit" "UnitType" NOT NULL DEFAULT 'PCS',
ALTER COLUMN "quantity" SET DEFAULT 1,
ALTER COLUMN "quantity" SET DATA TYPE DECIMAL(10,3);
