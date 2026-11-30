import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  NormalizedOptionalText,
  NormalizedText,
} from '../../../common/validation/text-transforms.js';
import {
  OPENING_BALANCE_SOURCES,
  TREASURY_ACCOUNT_KINDS,
  type OpeningBalanceSourceValue,
  type TreasuryAccountKindValue,
} from '../application/treasury.models.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export class SaveTreasuryAccountDto {
  @ApiProperty({ enum: TREASURY_ACCOUNT_KINDS })
  @IsIn(TREASURY_ACCOUNT_KINDS, {
    message: 'El tipo de caja o cuenta no es válido.',
  })
  kind!: TreasuryAccountKindValue;

  @ApiProperty({ example: 'Caja General' })
  @NormalizedText()
  @IsString({ message: 'El nombre de la caja o cuenta es obligatorio.' })
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 120 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(120)
  institutionName?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 40 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(40)
  accountMask?: string | null;

  @ApiPropertyOptional({ default: 'COP' })
  @IsOptional()
  @NormalizedText()
  @IsString()
  @MaxLength(3)
  currencyCode?: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 150 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(150)
  responsibleName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  directiveId?: number | null;

  @ApiProperty({ default: true })
  @IsBoolean()
  isActive!: boolean;
}

export class OpeningFundEntryDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  fundId!: number;

  @ApiProperty()
  @Type(() => Number)
  @IsNumber({}, { message: 'El monto del fondo debe ser numérico.' })
  amount!: number;
}

export class OpeningAccountEntryDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  treasuryAccountId!: number;

  @ApiProperty()
  @Type(() => Number)
  @IsNumber({}, { message: 'El monto de la cuenta debe ser numérico.' })
  amount!: number;
}

export class SaveOpeningBalancesDto {
  @ApiProperty({ example: 2026 })
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;

  @ApiPropertyOptional({ nullable: true, example: '2026-01-01' })
  @IsOptional()
  @Matches(ISO_DATE, { message: 'Fecha de corte inválida (AAAA-MM-DD).' })
  effectiveOn?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 120 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(120)
  actaReference?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 255 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(255)
  notes?: string | null;

  @ApiPropertyOptional({
    enum: OPENING_BALANCE_SOURCES,
    default: 'INITIAL_ONBOARDING',
  })
  @IsOptional()
  @IsIn(OPENING_BALANCE_SOURCES)
  source?: OpeningBalanceSourceValue;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requireBalanced?: boolean;

  @ApiProperty({ type: [OpeningFundEntryDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OpeningFundEntryDto)
  funds!: OpeningFundEntryDto[];

  @ApiProperty({ type: [OpeningAccountEntryDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OpeningAccountEntryDto)
  treasuryAccounts!: OpeningAccountEntryDto[];
}

export class CreateTreasuryHandoverDto {
  @ApiProperty({ example: 2026 })
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;

  @ApiProperty({ example: '2026-11-29' })
  @Matches(ISO_DATE, { message: 'Fecha de empalme inválida (AAAA-MM-DD).' })
  effectiveOn!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 120 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(120)
  actaReference?: string | null;

  @ApiProperty({ maxLength: 150 })
  @NormalizedText()
  @IsString({ message: 'Indica el nombre del tesorero saliente.' })
  @MaxLength(150)
  outgoingTreasurerName!: string;

  @ApiProperty({ maxLength: 150 })
  @NormalizedText()
  @IsString({ message: 'Indica el nombre del tesorero entrante.' })
  @MaxLength(150)
  incomingTreasurerName!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 150 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(150)
  pastorName?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 150 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(150)
  fiscalName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  notes?: string | null;
}

export class CreateInternalTransferDto {
  @ApiProperty({ example: '2026-11-29' })
  @Matches(ISO_DATE, { message: 'Fecha inválida (AAAA-MM-DD).' })
  postedOn!: string;

  @ApiProperty()
  @Type(() => Number)
  @IsNumber({}, { message: 'El monto debe ser numérico.' })
  amount!: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  fromFundId?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  toFundId?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  fromTreasuryAccountId?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  toTreasuryAccountId?: number | null;

  @ApiProperty({ maxLength: 255 })
  @NormalizedText()
  @IsString({ message: 'La descripción del traslado es obligatoria.' })
  @MaxLength(255)
  description!: string;
}

export class VoidInternalTransferDto {
  @ApiProperty({ maxLength: 255 })
  @NormalizedText()
  @IsString({ message: 'Indica el motivo de anulación.' })
  @MaxLength(255)
  reason!: string;
}

export class YearQueryDto {
  @ApiPropertyOptional({ example: 2026 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year?: number;
}
