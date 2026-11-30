import { Body, Controller, Get, Put } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import {
  AccountingPermissions,
  CATALOG_READ_PERMISSIONS,
} from '../../../common/accounting/accounting-permissions.js';
import { CurrentTenant } from '../../../common/security/current-user.decorators.js';
import {
  RequireAnyPermission,
  RequirePermissions,
} from '../../../common/security/permissions.decorator.js';
import { ApiTenantScope } from '../../../common/tenancy/api-tenant-scope.decorator.js';
import type { TenantContext } from '../../../common/tenancy/tenant-context.js';
import {
  TreasuryProfileService,
  type TreasuryProfileView,
} from '../application/treasury-profile.service.js';

export class SaveTreasuryProfileDto {
  @ApiPropertyOptional({ nullable: true, maxLength: 150 })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  pastorName?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 40 })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  pastorDocument?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  pastorDocumentPlace?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 150 })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  treasurerName?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 150 })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  fiscalName?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  motto?: string | null;
}

export class ResolvedSignatoriesDto {
  @ApiProperty({ nullable: true, type: String }) pastorName!: string | null;
  @ApiProperty({ nullable: true, type: String }) pastorDocument!:
    | string
    | null;
  @ApiProperty({ nullable: true, type: String }) pastorDocumentPlace!:
    | string
    | null;
  @ApiProperty({ nullable: true, type: String }) treasurerName!: string | null;
  @ApiProperty({ nullable: true, type: String }) fiscalName!: string | null;
  @ApiProperty({ nullable: true, type: String }) motto!: string | null;
}

export class TreasuryProfileDto extends ResolvedSignatoriesDto {
  @ApiProperty() congregationId!: number;
  @ApiProperty({ type: ResolvedSignatoriesDto })
  resolved!: ResolvedSignatoriesDto;
}

@ApiTags('accounting-setup')
@ApiTenantScope()
@Controller('accounting/treasury-profile')
export class TreasuryProfileController {
  constructor(private readonly profiles: TreasuryProfileService) {}

  @Get()
  @RequireAnyPermission(...CATALOG_READ_PERMISSIONS)
  @ApiOperation({
    summary:
      'Ficha de tesorería y firmantes de la congregación (sobrescrituras + datos vivos)',
  })
  @ApiOkResponse({ type: TreasuryProfileDto })
  get(@CurrentTenant() tenant: TenantContext): Promise<TreasuryProfileView> {
    return this.profiles.get(tenant);
  }

  @Put()
  @RequirePermissions(AccountingPermissions.budgetsManage)
  @ApiOperation({
    summary:
      'Guarda las sobrescrituras de firmantes, cédula del pastor y lema institucional',
  })
  @ApiOkResponse({ type: TreasuryProfileDto })
  upsert(
    @CurrentTenant() tenant: TenantContext,
    @Body() body: SaveTreasuryProfileDto,
  ): Promise<TreasuryProfileView> {
    return this.profiles.upsert(tenant, body);
  }
}
