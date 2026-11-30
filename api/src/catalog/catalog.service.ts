import { Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { CatalogIndex } from './catalog-index';

@Injectable()
export class CatalogService implements OnModuleInit {
  private readonly logger = new Logger(CatalogService.name);
  private index: CatalogIndex = new CatalogIndex([], [], []);

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    await this.reload();
  }

  async reload() {
    const [brands, colors, equivalences] = await Promise.all([
      this.prisma.brand.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.color.findMany({ include: { brand: { select: { code: true } } } }),
      this.prisma.equivalence.findMany(),
    ]);
    this.index = new CatalogIndex(
      brands,
      colors.map((c) => ({ id: c.id, brandCode: c.brand.code, code: c.code, name: c.name, hex: c.hex })),
      equivalences,
    );
    this.logger.log(`Catálogo cargado: ${this.index.size} colores, ${brands.length} marcas`);
    if (this.index.size === 0) this.logger.warn('Catálogo vacío: ejecuta el seed (npm run seed)');
  }

  get catalog() {
    return this.index;
  }

  requireBrand(code: string) {
    const brand = this.index.brand(code);
    if (!brand) throw new NotFoundException(`Marca desconocida: ${code}`);
    return brand;
  }

  requireColor(brand: string, code: string) {
    this.requireBrand(brand);
    const color = this.index.find(brand, code);
    if (!color) throw new NotFoundException(`No existe el color ${code} en ${brand}`);
    return color;
  }
}
