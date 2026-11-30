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
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  NormalizedOptionalText,
  NormalizedText,
} from '../../../common/validation/text-transforms.js';
import {
  DIRECTIVE_KINDS,
  DIRECTIVE_MEMBER_CLOSE_STATUSES,
  type DirectiveFundMode,
  type DirectiveKindValue,
} from '../application/governance.models.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const FUND_MODES: readonly DirectiveFundMode[] = [
  'CREATE_LOCAL',
  'LINK_EXISTING',
  'NONE',
];

export class CreateDirectiveRoleDto {
  @ApiPropertyOptional({ nullable: true, maxLength: 40 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(40)
  code?: string | null;

  @ApiProperty({ example: 'Secretario(a) de actas' })
  @NormalizedText()
  @IsString({ message: 'El nombre del cargo es obligatorio.' })
  @MaxLength(100)
  name!: string;

  @ApiProperty({ default: true })
  @IsBoolean({ message: 'Indica si el cargo es exclusivo.' })
  isExclusive!: boolean;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  displayOrder?: number;
}

export class CreateDirectiveDto {
  @ApiProperty({ enum: DIRECTIVE_KINDS })
  @IsIn(DIRECTIVE_KINDS, { message: 'El tipo de directiva no es válido.' })
  kind!: DirectiveKindValue;

  @ApiProperty({ example: 'Comité de Caballeros' })
  @NormalizedText()
  @IsString({ message: 'El nombre de la directiva es obligatorio.' })
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 500 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiProperty({ default: true })
  @IsBoolean()
  isActive!: boolean;

  @ApiPropertyOptional({ enum: FUND_MODES, default: 'CREATE_LOCAL' })
  @IsOptional()
  @IsIn(FUND_MODES)
  fundMode?: DirectiveFundMode;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  fundId?: number | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 120 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(120)
  fundName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'El saldo inicial debe ser numérico.' })
  openingBalance?: number | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 100 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(100)
  termLabel?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '2026-01-01' })
  @IsOptional()
  @Matches(ISO_DATE, { message: 'Fecha de inicio inválida (AAAA-MM-DD).' })
  termStartedOn?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '2026-01-01' })
  @IsOptional()
  @Matches(ISO_DATE, { message: 'Fecha de elección inválida (AAAA-MM-DD).' })
  electionDate?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 120 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(120)
  actaReference?: string | null;
}

export class UpdateDirectiveDto {
  @ApiProperty({ enum: DIRECTIVE_KINDS })
  @IsIn(DIRECTIVE_KINDS)
  kind!: DirectiveKindValue;

  @ApiProperty()
  @NormalizedText()
  @IsString({ message: 'El nombre es obligatorio.' })
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiProperty()
  @IsBoolean()
  isActive!: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  fundId?: number | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  syncFundName?: boolean;
}

export class AssignDirectiveMemberDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt({ message: 'Selecciona un miembro.' })
  @Min(1)
  memberId!: number;

  @ApiProperty()
  @Type(() => Number)
  @IsInt({ message: 'Selecciona el cargo.' })
  @Min(1)
  roleId!: number;

  @ApiProperty({ example: '2026-01-15' })
  @Matches(ISO_DATE, { message: 'Fecha de inicio inválida (AAAA-MM-DD).' })
  startedOn!: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INTERIM'], default: 'ACTIVE' })
  @IsOptional()
  @IsIn(['ACTIVE', 'INTERIM'])
  status?: 'ACTIVE' | 'INTERIM';

  @ApiPropertyOptional({ nullable: true, maxLength: 255 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(255)
  changeReason?: string | null;
}

export class ReplaceDirectiveMemberDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt({ message: 'Selecciona el integrante entrante.' })
  @Min(1)
  incomingMemberId!: number;

  @ApiProperty({ example: '2026-06-01' })
  @Matches(ISO_DATE, { message: 'Fecha de retiro inválida (AAAA-MM-DD).' })
  endedOn!: string;

  @ApiProperty({ example: '2026-06-01' })
  @Matches(ISO_DATE, { message: 'Fecha de inicio inválida (AAAA-MM-DD).' })
  startedOn!: string;

  @ApiPropertyOptional({ enum: DIRECTIVE_MEMBER_CLOSE_STATUSES, default: 'REPLACED' })
  @IsOptional()
  @IsIn(['REPLACED', 'RESIGNED', 'REMOVED'])
  outgoingStatus?: 'REPLACED' | 'RESIGNED' | 'REMOVED';

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INTERIM'], default: 'ACTIVE' })
  @IsOptional()
  @IsIn(['ACTIVE', 'INTERIM'])
  incomingStatus?: 'ACTIVE' | 'INTERIM';

  @ApiProperty({ maxLength: 255 })
  @NormalizedText()
  @IsString({ message: 'Indica el motivo del relevo.' })
  @MaxLength(255)
  changeReason!: string;
}

export class CloseDirectiveMemberDto {
  @ApiProperty({ example: '2026-06-01' })
  @Matches(ISO_DATE, { message: 'Fecha de retiro inválida (AAAA-MM-DD).' })
  endedOn!: string;

  @ApiPropertyOptional({ enum: DIRECTIVE_MEMBER_CLOSE_STATUSES, default: 'RESIGNED' })
  @IsOptional()
  @IsIn(['RESIGNED', 'REMOVED', 'REPLACED'])
  status?: 'RESIGNED' | 'REMOVED' | 'REPLACED';

  @ApiProperty({ maxLength: 255 })
  @NormalizedText()
  @IsString({ message: 'Indica el motivo del retiro.' })
  @MaxLength(255)
  changeReason!: string;
}

export class RenewDirectiveTermDto {
  @ApiProperty({ example: 'Vigencia 2027' })
  @NormalizedText()
  @IsString({ message: 'La etiqueta de la vigencia es obligatoria.' })
  @MaxLength(100)
  label!: string;

  @ApiProperty({ example: '2027-01-01' })
  @Matches(ISO_DATE, { message: 'Fecha de inicio inválida (AAAA-MM-DD).' })
  startedOn!: string;

  @ApiPropertyOptional({ nullable: true, example: '2026-12-31' })
  @IsOptional()
  @Matches(ISO_DATE, { message: 'Fecha de cierre inválida (AAAA-MM-DD).' })
  previousEndedOn?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '2026-12-15' })
  @IsOptional()
  @Matches(ISO_DATE, { message: 'Fecha de elección inválida (AAAA-MM-DD).' })
  electionDate?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 120 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(120)
  actaReference?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 500 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(500)
  notes?: string | null;

  @ApiPropertyOptional({ type: [AssignDirectiveMemberDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AssignDirectiveMemberDto)
  members?: AssignDirectiveMemberDto[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  createHandover?: boolean;

  @ApiPropertyOptional({ nullable: true, maxLength: 150 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(150)
  outgoingLeaderName?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 150 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(150)
  incomingLeaderName?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 150 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(150)
  witnessName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  observations?: string | null;
}

export class CreateDirectiveHandoverDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  outgoingTermId?: number | null;

  @ApiProperty()
  @Type(() => Number)
  @IsInt({ message: 'Selecciona la vigencia entrante.' })
  @Min(1)
  incomingTermId!: number;

  @ApiProperty({ example: '2026-11-29' })
  @Matches(ISO_DATE, { message: 'Fecha de entrega inválida (AAAA-MM-DD).' })
  handoverDate!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  deliveredBalance?: number | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 150 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(150)
  outgoingLeaderName?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 150 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(150)
  incomingLeaderName?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 150 })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(150)
  witnessName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  observations?: string | null;
}

export class MemberCandidatesQueryDto {
  @ApiProperty({ minLength: 2 })
  @NormalizedText()
  @IsString()
  q!: string;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number;
}
