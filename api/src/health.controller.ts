import { Controller, Get } from '@nestjs/common';
import { Public } from './auth/public.decorator';
import { CatalogService } from './catalog/catalog.service';
import { PrismaService } from './prisma.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
  ) {}

  @Public()
  @Get()
  async health() {
    await this.prisma.$queryRaw`SELECT 1`;
    return { status: 'ok', colors: this.catalog.catalog.size };
  }
}
