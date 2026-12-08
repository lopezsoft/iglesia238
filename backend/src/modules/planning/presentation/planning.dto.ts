import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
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
  ANNUAL_SCHEDULE_STATUSES,
  RECURRENCE_PATTERNS,
  SCHEDULE_EVENT_CATEGORIES,
  SCHEDULE_EVENT_SCOPES,
  SCHEDULE_EVENT_STATUSES,
  SPACE_COLOR_TOKENS,
  WORK_PLAN_DELIVERY_CHANNELS,
  type AnnualScheduleStatusValue,
  type RecurrencePattern,
  type ScheduleEventCategoryValue,
  type ScheduleEventScopeValue,
  type ScheduleEventStatusValue,
  type WorkPlanDeliveryChannelValue,
} from '../domain/planning.models.js';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DECISION_CHOICES = [
  'APPROVED',
  'ADJUSTMENT_REQUESTED',
  'REJECTED',
] as const;

export class PlanningYearQueryDto {
  @ApiPropertyOptional({ example: 2026 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'El año no es válido.' })
  @Min(2000)
  @Max(2100)
  year?: number;
}

export class PlanningExportQueryDto extends PlanningYearQueryDto {
  @ApiPropertyOptional({ example: 7 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  month?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  directiveId?: number;
}

export class ListPlanningEventsQueryDto extends PlanningYearQueryDto {
  @ApiPropertyOptional({ example: '2026-01-01' })
  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_RE)
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_RE)
  to?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  directiveId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  spaceId?: number;

  @ApiPropertyOptional({ enum: SCHEDULE_EVENT_STATUSES })
  @IsOptional()
  @IsIn(SCHEDULE_EVENT_STATUSES)
  status?: ScheduleEventStatusValue;
}

export class SaveSpaceDto {
  @ApiProperty({ example: 'Templo Principal' })
  @NormalizedText()
  @IsString({ message: 'El nombre del espacio es obligatorio.' })
  @MaxLength(100)
  name!: string;

  @ApiPropertyOptional({ nullable: true, example: 250 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  capacity?: number | null;

  @ApiPropertyOptional({ enum: SPACE_COLOR_TOKENS, default: 'slate' })
  @IsOptional()
  @IsIn(SPACE_COLOR_TOKENS)
  colorToken?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isExclusive?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateSpaceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @NormalizedText()
  @IsString()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  capacity?: number | null;

  @ApiPropertyOptional({ enum: SPACE_COLOR_TOKENS })
  @IsOptional()
  @IsIn(SPACE_COLOR_TOKENS)
  colorToken?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isExclusive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ChangeScheduleStatusDto {
  @ApiProperty({ enum: ANNUAL_SCHEDULE_STATUSES })
  @IsIn(ANNUAL_SCHEDULE_STATUSES)
  status!: AnnualScheduleStatusValue;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(120)
  approvalActaRef?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

export class CopyScheduleDto {
  @ApiProperty({ example: 2025 })
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  sourceYear!: number;

  @ApiProperty({ example: 2026 })
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  targetYear!: number;
}

export class CheckEventConflictsDto {
  @ApiProperty({ example: 2026 })
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  excludeEventId?: number | null;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  directiveId!: number;

  @ApiProperty()
  @NormalizedText()
  @IsString()
  @MaxLength(150)
  title!: string;

  @ApiProperty({ enum: SCHEDULE_EVENT_SCOPES })
  @IsIn(SCHEDULE_EVENT_SCOPES)
  scope!: ScheduleEventScopeValue;

  @ApiProperty({ example: '2026-07-18' })
  @IsString()
  @Matches(ISO_DATE_RE)
  startsOn!: string;

  @ApiProperty({ example: '2026-07-18' })
  @IsString()
  @Matches(ISO_DATE_RE)
  endsOn!: string;

  @ApiProperty()
  @IsBoolean()
  isAllDay!: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1439)
  startMinute?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1440)
  endMinute?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  spaceId?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  responsibleMemberId?: number | null;

  @ApiPropertyOptional({ enum: RECURRENCE_PATTERNS })
  @IsOptional()
  @IsIn(RECURRENCE_PATTERNS)
  recurrence?: RecurrencePattern;

  @ApiPropertyOptional({ minimum: 1, maximum: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  recurrenceCount?: number;
}

export class SaveScheduleEventDto {
  @ApiProperty({ example: 2026 })
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  directiveId!: number;

  @ApiProperty()
  @NormalizedText()
  @IsString()
  @MaxLength(150)
  title!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional({ enum: SCHEDULE_EVENT_CATEGORIES })
  @IsOptional()
  @IsIn(SCHEDULE_EVENT_CATEGORIES)
  category?: ScheduleEventCategoryValue;

  @ApiPropertyOptional({ enum: SCHEDULE_EVENT_SCOPES })
  @IsOptional()
  @IsIn(SCHEDULE_EVENT_SCOPES)
  scope?: ScheduleEventScopeValue;

  @ApiProperty({ example: '2026-07-18' })
  @IsString()
  @Matches(ISO_DATE_RE)
  startsOn!: string;

  @ApiProperty({ example: '2026-07-18' })
  @IsString()
  @Matches(ISO_DATE_RE)
  endsOn!: string;

  @ApiProperty()
  @IsBoolean()
  isAllDay!: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1439)
  startMinute?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1440)
  endMinute?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  spaceId?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(150)
  externalLocation?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  responsibleMemberId?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  budgetLineId?: number | null;

  @ApiPropertyOptional({ enum: ['TENTATIVE', 'CONFIRMED', 'RESCHEDULED', 'COMPLETED'] })
  @IsOptional()
  @IsIn(['TENTATIVE', 'CONFIRMED', 'RESCHEDULED', 'COMPLETED'])
  status?: Exclude<ScheduleEventStatusValue, 'CANCELLED'>;

  @ApiPropertyOptional({ enum: RECURRENCE_PATTERNS })
  @IsOptional()
  @IsIn(RECURRENCE_PATTERNS)
  recurrence?: RecurrencePattern;

  @ApiPropertyOptional({ minimum: 1, maximum: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  recurrenceCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  acknowledgeWarnings?: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(255)
  conflictNote?: string | null;
}

export class MoveScheduleEventDto {
  @ApiProperty({ example: '2026-07-25' })
  @IsString()
  @Matches(ISO_DATE_RE)
  startsOn!: string;

  @ApiProperty({ example: '2026-07-25' })
  @IsString()
  @Matches(ISO_DATE_RE)
  endsOn!: string;

  @ApiProperty()
  @IsBoolean()
  isAllDay!: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1439)
  startMinute?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1440)
  endMinute?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  spaceId?: number | null;

  @ApiProperty({ example: 'Ajuste solicitado por coordinación de jóvenes' })
  @NormalizedText()
  @IsString()
  @MaxLength(255)
  reason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  acknowledgeWarnings?: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(255)
  conflictNote?: string | null;
}

export class CancelScheduleEventDto {
  @ApiProperty()
  @NormalizedText()
  @IsString()
  @MaxLength(255)
  reason!: string;
}

export class UpsertWorkPlanDto {
  @ApiProperty({ example: 2026 })
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  directiveId!: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  directiveTermId?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_RE)
  receivedOn?: string | null;

  @ApiPropertyOptional({ enum: WORK_PLAN_DELIVERY_CHANNELS, nullable: true })
  @IsOptional()
  @IsIn(WORK_PLAN_DELIVERY_CHANNELS)
  receivedChannel?: WorkPlanDeliveryChannelValue | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(120)
  presenterLabel?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(600)
  objective?: string | null;
}

export class SaveWorkPlanItemDto {
  @ApiProperty()
  @NormalizedText()
  @IsString()
  @MaxLength(150)
  title!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional({ enum: SCHEDULE_EVENT_CATEGORIES })
  @IsOptional()
  @IsIn(SCHEDULE_EVENT_CATEGORIES)
  category?: ScheduleEventCategoryValue;

  @ApiPropertyOptional({ enum: SCHEDULE_EVENT_SCOPES })
  @IsOptional()
  @IsIn(SCHEDULE_EVENT_SCOPES)
  scope?: ScheduleEventScopeValue;

  @ApiProperty()
  @IsString()
  @Matches(ISO_DATE_RE)
  proposedStartsOn!: string;

  @ApiProperty()
  @IsString()
  @Matches(ISO_DATE_RE)
  proposedEndsOn!: string;

  @ApiProperty()
  @IsBoolean()
  isAllDay!: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1439)
  startMinute?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1440)
  endMinute?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  preferredSpaceId?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  estimatedBudget?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  budgetLineId?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  displayOrder?: number;
}

export class BatchWorkPlanItemsDto {
  @ApiProperty({ type: [SaveWorkPlanItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SaveWorkPlanItemDto)
  items!: SaveWorkPlanItemDto[];
}

export class ImportWorkPlanCsvDto {
  @ApiProperty()
  @IsString()
  csvText!: string;
}

export class ItemDecisionDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  workPlanItemId!: number;

  @ApiProperty({ enum: DECISION_CHOICES })
  @IsIn(DECISION_CHOICES)
  decision!: 'APPROVED' | 'ADJUSTMENT_REQUESTED' | 'REJECTED';

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(500)
  comment?: string | null;
}

export class RecordWorkPlanDecisionsDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(120)
  actaReference?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(500)
  reviewSummary?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  scheduleImmediately?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  acknowledgeWarnings?: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(255)
  conflictNote?: string | null;

  @ApiProperty({ type: [ItemDecisionDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ItemDecisionDto)
  decisions!: ItemDecisionDto[];
}

export class ScheduleApprovedItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_RE)
  startsOn?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(ISO_DATE_RE)
  endsOn?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isAllDay?: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1439)
  startMinute?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1440)
  endMinute?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  spaceId?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(150)
  externalLocation?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  responsibleMemberId?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  budgetLineId?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  acknowledgeWarnings?: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @NormalizedOptionalText()
  @IsString()
  @MaxLength(255)
  conflictNote?: string | null;
}
