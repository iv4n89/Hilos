import { BadRequestException, Controller, Get, Param, Query } from '@nestjs/common';
import { strip } from './catalog-index';
import { CatalogService } from './catalog.service';
import { normalizeHex } from './color-math';

@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('brands')
  brands() {
    const ix = this.catalog.catalog;
    return ix.brands.map((b) => ({ ...b, colorCount: ix.colorsOf(b.code).length }));
  }

  @Get('colors')
  search(@Query('brand') brand = 'dmc', @Query('q') q = '', @Query('limit') limit = '30') {
    this.catalog.requireBrand(brand);
    const n = Math.min(Math.max(parseInt(limit, 10) || 30, 1), 600);
    return this.catalog.catalog.search(brand, q, n).map(strip);
  }

  @Get('colors/:brand/:code')
  detail(@Param('brand') brand: string, @Param('code') code: string) {
    const color = this.catalog.requireColor(brand, code);
    return { color: strip(color), dmc: this.catalog.catalog.toDmc(color) };
  }

  /**
   * Conversor: ?from=anchor&code=403[&to=madeira]  ó  ?hex=#AABBCC[&to=dmc]
   * Sin `to` devuelve todas las marcas.
   */
  @Get('convert')
  convert(@Query('from') from?: string, @Query('code') code?: string, @Query('hex') hex?: string, @Query('to') to?: string) {
    const ix = this.catalog.catalog;
    const targets = to ? [this.catalog.requireBrand(to).code] : ix.brands.map((b) => b.code);
    if (hex) {
      const h = normalizeHex(hex);
      if (!h) throw new BadRequestException('Hex inválido');
      return {
        source: { brand: null, code: null, name: null, hex: h, hexDerived: false },
        results: targets.map((t) => ({ brand: t, matches: ix.fromHex(h, t, 3) })),
      };
    }
    if (!from || !code) throw new BadRequestException('Indica from+code o hex');
    const source = this.catalog.requireColor(from, code);
    return {
      source: strip(source),
      results: targets.filter((t) => t !== source.brand).map((t) => ({ brand: t, matches: ix.convert(source, t) })),
    };
  }
}
