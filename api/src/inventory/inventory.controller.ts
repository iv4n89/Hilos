import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { AddInventoryDto, AdjustDto, UpdateInventoryDto } from './inventory.dto';
import { InventoryFilter, InventoryService } from './inventory.service';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  list(@Query('q') q?: string, @Query('filter') filter?: InventoryFilter) {
    return this.inventory.list(q, filter);
  }

  @Get('stats')
  stats() {
    return this.inventory.stats();
  }

  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="hilos.csv"')
  export() {
    return this.inventory.exportCsv();
  }

  /** Previsualiza a qué DMC se convertiría sin guardar */
  @Post('preview')
  @HttpCode(200)
  preview(@Body() dto: AddInventoryDto) {
    return this.inventory.resolve(dto);
  }

  @Post()
  add(@Body() dto: AddInventoryDto) {
    return this.inventory.add(dto);
  }

  @Post('dmc/:code/adjust')
  @HttpCode(200)
  adjustDmc(@Param('code') code: string, @Body() dto: AdjustDto) {
    return this.inventory.adjustDmc(code, dto.delta);
  }

  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateInventoryDto) {
    return this.inventory.update(id, dto);
  }

  @Post(':id/adjust')
  @HttpCode(200)
  adjust(@Param('id', ParseIntPipe) id: number, @Body() dto: AdjustDto) {
    return this.inventory.adjust(id, dto.delta);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.inventory.remove(id);
  }
}
