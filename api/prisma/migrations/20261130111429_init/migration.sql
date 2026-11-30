-- CreateEnum
CREATE TYPE "EquivalenceSource" AS ENUM ('CHART', 'MANUAL');

-- CreateEnum
CREATE TYPE "ConversionMethod" AS ENUM ('NATIVE', 'CHART', 'COMPUTED', 'MANUAL');

-- CreateTable
CREATE TABLE "Brand" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "hasHex" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Brand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Color" (
    "id" SERIAL NOT NULL,
    "brandId" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT,
    "hex" TEXT,

    CONSTRAINT "Color_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Equivalence" (
    "id" SERIAL NOT NULL,
    "colorId" INTEGER NOT NULL,
    "dmcColorId" INTEGER NOT NULL,
    "source" "EquivalenceSource" NOT NULL DEFAULT 'CHART',

    CONSTRAINT "Equivalence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryItem" (
    "id" SERIAL NOT NULL,
    "dmcColorId" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "originBrand" TEXT NOT NULL,
    "originCode" TEXT NOT NULL,
    "originName" TEXT,
    "originHex" TEXT,
    "method" "ConversionMethod" NOT NULL,
    "deltaE" DOUBLE PRECISION,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InventoryItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Brand_code_key" ON "Brand"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Color_brandId_code_key" ON "Color"("brandId", "code");

-- CreateIndex
CREATE INDEX "Equivalence_dmcColorId_idx" ON "Equivalence"("dmcColorId");

-- CreateIndex
CREATE UNIQUE INDEX "Equivalence_colorId_dmcColorId_key" ON "Equivalence"("colorId", "dmcColorId");

-- CreateIndex
CREATE INDEX "InventoryItem_dmcColorId_idx" ON "InventoryItem"("dmcColorId");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryItem_dmcColorId_originBrand_originCode_key" ON "InventoryItem"("dmcColorId", "originBrand", "originCode");

-- AddForeignKey
ALTER TABLE "Color" ADD CONSTRAINT "Color_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Equivalence" ADD CONSTRAINT "Equivalence_colorId_fkey" FOREIGN KEY ("colorId") REFERENCES "Color"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Equivalence" ADD CONSTRAINT "Equivalence_dmcColorId_fkey" FOREIGN KEY ("dmcColorId") REFERENCES "Color"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_dmcColorId_fkey" FOREIGN KEY ("dmcColorId") REFERENCES "Color"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
