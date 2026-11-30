import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class AddInventoryDto {
  /** Código de marca del catálogo (dmc, anchor…) o nombre libre de otra marca */
  @IsString() @MinLength(1) @MaxLength(40) @Transform(trim)
  brand: string;

  @IsString() @MinLength(1) @MaxLength(20) @Transform(trim)
  code: string;

  /** Obligatorio para marcas/colores que no están en el catálogo (salvo dmcCode) */
  @IsOptional() @Matches(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i, { message: 'hex debe ser #RRGGBB' })
  hex?: string;

  @IsOptional() @IsString() @MaxLength(80) @Transform(trim)
  name?: string;

  /** Fuerza el DMC destino (por ejemplo, otra opción de la lista de candidatos) */
  @IsOptional() @IsString() @MaxLength(10) @Transform(trim)
  dmcCode?: string;

  @IsInt() @Min(0) @Max(999)
  quantity: number = 1;

  @IsOptional() @IsString() @MaxLength(500)
  notes?: string;
}

export class UpdateInventoryDto {
  @IsOptional() @IsInt() @Min(0) @Max(999)
  quantity?: number;

  @IsOptional() @IsString() @MaxLength(500)
  notes?: string;

  @IsOptional() @IsString() @MaxLength(10) @Transform(trim)
  dmcCode?: string;
}

export class AdjustDto {
  @IsInt() @Min(-999) @Max(999)
  delta: number;
}
