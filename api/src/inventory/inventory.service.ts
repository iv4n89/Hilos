import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConversionMethod, InventoryItem, Prisma } from '@prisma/client';
import { CatalogService } from '../catalog/catalog.service';
import { CatalogColor, Match, strip } from '../catalog/catalog-index';
import { hexToLab, deltaE2000, normalizeHex } from '../catalog/color-math';
import { PrismaService } from '../prisma.service';
import { AddInventoryDto, UpdateInventoryDto } from './inventory.dto';

export type InventoryFilter = 'all' | 'in-stock' | 'empty';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
  ) {}

  private get ix() {
    return this.catalog.catalog;
  }

  /** Resuelve a qué DMC va un hilo y con qué método, sin guardar nada. */
  resolve(dto: AddInventoryDto) {
    const brandKey = dto.brand.toLowerCase();
    const known = this.ix.brand(brandKey);
    const source = known ? this.ix.find(brandKey, dto.code) : null;
    if (known && !source && !dto.hex && !dto.dmcCode) {
      throw new NotFoundException(`No existe el color ${dto.code} en ${known.name}. Indica su color (hex) o un DMC.`);
    }

    const hex = dto.hex ? normalizeHex(dto.hex) : source?.hex ?? null;
    const candidates: Match[] = source ? this.ix.toDmc(source) : hex ? this.ix.fromHex(hex, 'dmc', 5) : [];

    let chosen: { dmc: CatalogColor; method: ConversionMethod; deltaE: number | null };
    if (dto.dmcCode) {
      const dmc = this.ix.find('dmc', dto.dmcCode);
      if (!dmc) throw new NotFoundException(`DMC ${dto.dmcCode} no existe`);
      const fromList = candidates.find((c) => c.color.id === dmc.id);
      chosen = {
        dmc,
        method: (fromList?.method as ConversionMethod) ?? ConversionMethod.MANUAL,
        deltaE: fromList?.deltaE ?? (hex && dmc.hex ? round(deltaE2000(hexToLab(hex), hexToLab(dmc.hex))) : null),
      };
    } else {
      const best = candidates[0];
      if (!best) throw new BadRequestException('Para una marca fuera del catálogo indica su color (hex) o el DMC equivalente');
      chosen = { dmc: this.ix.byIdOrNull(best.color.id)!, method: best.method as ConversionMethod, deltaE: best.deltaE };
    }

    return {
      origin: {
        brand: known ? known.code : dto.brand,
        code: source?.code ?? dto.code.toUpperCase(),
        name: dto.name || source?.name || null,
        hex,
      },
      dmc: strip(chosen.dmc),
      method: chosen.method,
      deltaE: chosen.deltaE,
      candidates,
    };
  }

  async add(dto: AddInventoryDto) {
    const r = this.resolve(dto);
    const where = {
      dmcColorId_originBrand_originCode: { dmcColorId: r.dmc.id, originBrand: r.origin.brand, originCode: r.origin.code },
    };
    const item = await this.prisma.inventoryItem.upsert({
      where,
      create: {
        dmcColorId: r.dmc.id,
        quantity: dto.quantity,
        originBrand: r.origin.brand,
        originCode: r.origin.code,
        originName: r.origin.name,
        originHex: r.origin.hex,
        method: r.method,
        deltaE: r.deltaE,
        notes: dto.notes,
      },
      update: { quantity: { increment: dto.quantity }, ...(dto.notes ? { notes: dto.notes } : {}) },
    });
    return { item: this.present(item), conversion: r };
  }

  async list(q = '', filter: InventoryFilter = 'all') {
    const items = await this.prisma.inventoryItem.findMany({ orderBy: { createdAt: 'asc' } });
    const groups = new Map<number, { dmc: ReturnType<typeof strip>; total: number; items: ReturnType<InventoryService['present']>[] }>();
    for (const item of items) {
      const dmc = this.ix.byIdOrNull(item.dmcColorId);
      if (!dmc) continue;
      const g = groups.get(dmc.id) ?? { dmc: strip(dmc), total: 0, items: [] };
      g.total += item.quantity;
      g.items.push(this.present(item));
      groups.set(dmc.id, g);
    }
    const query = q.trim().toLowerCase();
    return [...groups.values()]
      .filter((g) => (filter === 'in-stock' ? g.total > 0 : filter === 'empty' ? g.total === 0 : true))
      .filter(
        (g) =>
          !query ||
          g.dmc.code.toLowerCase().startsWith(query) ||
          g.dmc.name?.toLowerCase().includes(query) ||
          g.items.some((i) => i.originCode.toLowerCase().startsWith(query) || i.notes?.toLowerCase().includes(query)),
      )
      .sort((a, b) => compare(a.dmc.code, b.dmc.code));
  }

  async stats() {
    const [agg, groups] = await Promise.all([
      this.prisma.inventoryItem.aggregate({ _sum: { quantity: true }, _count: true }),
      this.prisma.inventoryItem.groupBy({ by: ['dmcColorId'], _sum: { quantity: true } }),
    ]);
    return {
      skeins: agg._sum.quantity ?? 0,
      entries: agg._count,
      dmcColors: groups.filter((g) => (g._sum.quantity ?? 0) > 0).length,
      empty: groups.filter((g) => (g._sum.quantity ?? 0) === 0).length,
      catalogSize: this.ix.colorsOf('dmc').length,
    };
  }

  async update(id: number, dto: UpdateInventoryDto) {
    const item = await this.get(id);
    const data: Prisma.InventoryItemUpdateInput = {};
    if (dto.quantity !== undefined) data.quantity = dto.quantity;
    if (dto.notes !== undefined) data.notes = dto.notes || null;
    if (dto.dmcCode) {
      const dmc = this.ix.find('dmc', dto.dmcCode);
      if (!dmc) throw new NotFoundException(`DMC ${dto.dmcCode} no existe`);
      if (dmc.id !== item.dmcColorId) {
        data.dmcColor = { connect: { id: dmc.id } };
        data.method = item.originBrand === 'dmc' ? ConversionMethod.NATIVE : ConversionMethod.MANUAL;
        data.deltaE = item.originHex && dmc.hex ? round(deltaE2000(hexToLab(item.originHex), hexToLab(dmc.hex))) : null;
      }
    }
    try {
      return this.present(await this.prisma.inventoryItem.update({ where: { id }, data }));
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Ya tienes ese mismo hilo asignado a ese DMC; ajusta la cantidad allí');
      }
      throw e;
    }
  }

  async adjust(id: number, delta: number) {
    const item = await this.get(id);
    const quantity = Math.max(0, item.quantity + delta);
    return this.present(await this.prisma.inventoryItem.update({ where: { id }, data: { quantity } }));
  }

  /** +/- rápido sobre un DMC: suma al hilo DMC propio; resta primero del DMC propio y luego del resto. */
  async adjustDmc(code: string, delta: number) {
    const dmc = this.ix.find('dmc', code);
    if (!dmc) throw new NotFoundException(`DMC ${code} no existe`);
    if (delta > 0) {
      return this.add({ brand: 'dmc', code: dmc.code, quantity: delta } as AddInventoryDto).then((r) => r.item);
    }
    let remaining = -delta;
    const items = await this.prisma.inventoryItem.findMany({ where: { dmcColorId: dmc.id, quantity: { gt: 0 } } });
    items.sort((a, b) => Number(b.originBrand === 'dmc') - Number(a.originBrand === 'dmc') || b.quantity - a.quantity);
    for (const item of items) {
      if (remaining <= 0) break;
      const take = Math.min(item.quantity, remaining);
      await this.prisma.inventoryItem.update({ where: { id: item.id }, data: { quantity: item.quantity - take } });
      remaining -= take;
    }
    return { dmc: dmc.code };
  }

  async remove(id: number) {
    await this.get(id);
    await this.prisma.inventoryItem.delete({ where: { id } });
  }

  async exportCsv() {
    const groups = await this.list();
    const rows = [['dmc', 'nombre_dmc', 'hex_dmc', 'cantidad', 'marca_original', 'codigo_original', 'metodo', 'deltaE', 'notas']];
    for (const g of groups) {
      for (const i of g.items) {
        rows.push([g.dmc.code, g.dmc.name ?? '', g.dmc.hex ?? '', String(i.quantity), i.originBrand, i.originCode, i.method, i.deltaE?.toString() ?? '', i.notes ?? '']);
      }
    }
    return rows.map((r) => r.map(csv).join(',')).join('\n') + '\n';
  }

  private async get(id: number) {
    const item = await this.prisma.inventoryItem.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Entrada no encontrada');
    return item;
  }

  private present(item: InventoryItem) {
    const brand = this.ix.brand(item.originBrand);
    return {
      id: item.id,
      dmcCode: this.ix.byIdOrNull(item.dmcColorId)?.code ?? null,
      quantity: item.quantity,
      originBrand: item.originBrand,
      originBrandName: brand?.name ?? item.originBrand,
      originCode: item.originCode,
      originName: item.originName,
      originHex: item.originHex,
      method: item.method,
      deltaE: item.deltaE,
      notes: item.notes,
      updatedAt: item.updatedAt,
    };
  }
}

const round = (n: number) => Math.round(n * 100) / 100;
const csv = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
function compare(a: string, b: string) {
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  if (Number.isNaN(na) !== Number.isNaN(nb)) return Number.isNaN(na) ? -1 : 1;
  return a.localeCompare(b);
}
