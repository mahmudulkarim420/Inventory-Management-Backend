-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- CreateIndex
CREATE INDEX IF NOT EXISTS "InventoryItem_serialNumber_idx" ON "InventoryItem" USING GIN ("serialNumber" gin_trgm_ops);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Product_name_idx" ON "Product" USING GIN ("name" gin_trgm_ops);
