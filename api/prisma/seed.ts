import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Catalog = {
  brands: { code: string; name: string; hasHex: boolean; description?: string }[];
  colors: { brand: string; code: string; name: string | null; hex: string | null }[];
  charts: { brand: string; code: string; dmc: string }[];
};

const prisma = new PrismaClient();

async function main() {
  const file = join(process.cwd(), 'prisma', 'data', 'catalog.json');
  const catalog: Catalog = JSON.parse(readFileSync(file, 'utf8'));

  const brandIds = new Map<string, number>();
  for (const b of catalog.brands) {
    const row = await prisma.brand.upsert({
      where: { code: b.code },
      create: b,
      update: { name: b.name, hasHex: b.hasHex, description: b.description },
    });
    brandIds.set(b.code, row.id);
  }

  await prisma.color.createMany({
    data: catalog.colors.map((c) => ({ brandId: brandIds.get(c.brand)!, code: c.code, name: c.name, hex: c.hex })),
    skipDuplicates: true,
  });
  // Mantiene nombres y hex al día si la carta cambia
  const existing = await prisma.color.findMany({ select: { id: true, brandId: true, code: true, name: true, hex: true } });
  const byKey = new Map(existing.map((c) => [`${c.brandId}|${c.code}`, c]));
  const updates = catalog.colors.filter((c) => {
    const row = byKey.get(`${brandIds.get(c.brand)}|${c.code}`);
    return row && (row.name !== c.name || row.hex !== c.hex);
  });
  for (const c of updates) {
    const row = byKey.get(`${brandIds.get(c.brand)}|${c.code}`)!;
    await prisma.color.update({ where: { id: row.id }, data: { name: c.name, hex: c.hex } });
  }

  const dmcId = brandIds.get('dmc')!;
  const charts = catalog.charts
    .map((e) => ({
      colorId: byKey.get(`${brandIds.get(e.brand)}|${e.code}`)?.id,
      dmcColorId: byKey.get(`${dmcId}|${e.dmc}`)?.id,
    }))
    .filter((e): e is { colorId: number; dmcColorId: number } => !!e.colorId && !!e.dmcColorId);
  await prisma.equivalence.createMany({ data: charts, skipDuplicates: true });

  console.log(`Catálogo: ${catalog.brands.length} marcas, ${existing.length} colores, ${charts.length} equivalencias (${updates.length} actualizados)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
