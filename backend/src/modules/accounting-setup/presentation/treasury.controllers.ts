import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  AccountingPermissions,
  CATALOG_READ_PERMISSIONS,
} from '../../../common/accounting/accounting-permissions.js';
import { PositiveIntPipe } from '../../../common/http/positive-int.pipe.js';
import {
  ClientIp,
  CurrentTenant,
} from '../../../common/security/current-user.decorators.js';
import {
  RequireAnyPermission,
  RequirePermissions,
} from '../../../common/security/permissions.decorator.js';
import { ApiTenantScope } from '../../../common/tenancy/api-tenant-scope.decorator.js';
import type { TenantContext } from '../../../common/tenancy/tenant-context.js';
import {
  InternalTransfersService,
  OpeningBalancesService,
  TreasuryAccountsService,
  TreasuryHandoversService,
} from '../application/treasury-opening.service.js';
import {
  CreateInternalTransferDto,
  CreateTreasuryHandoverDto,
  SaveOpeningBalancesDto,
  SaveTreasuryAccountDto,
  VoidInternalTransferDto,
  YearQueryDto,
} from './treasury.dto.js';

const MANAGE = AccountingPermissions.budgetsManage;

@ApiTags('accounting-setup')
@ApiTenantScope()
@Controller('accounting/treasury-accounts')
export class TreasuryAccountsController {
  constructor(private readonly accounts: TreasuryAccountsService) {}

  @Get()
  @RequireAnyPermission(...CATALOG_READ_PERMISSIONS)
  @ApiOperation({ summary: 'Cajas y cuentas bancarias de la sede activa' })
  @ApiOkResponse()
  list(@CurrentTenant() tenant: TenantContext) {
    return this.accounts.list(tenant);
  }

  @Post()
  @RequirePermissions(MANAGE)
  @ApiOperation({ summary: 'Crea una caja física, caja menor o cuenta bancaria' })
  @ApiCreatedResponse()
  create(
    @CurrentTenant() tenant: TenantContext,
    @Body() body: SaveTreasuryAccountDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.accounts.create(
      tenant,
      {
        kind: body.kind,
        name: body.name,
        institutionName: body.institutionName ?? null,
        accountMask: body.accountMask ?? null,
        currencyCode: body.currencyCode ?? 'COP',
        responsibleName: body.responsibleName ?? null,
        directiveId: body.directiveId ?? null,
        isActive: body.isActive,
      },
      ipAddress,
    );
  }

  @Put(':id')
  @RequirePermissions(MANAGE)
  @ApiOperation({ summary: 'Actualiza una caja o cuenta bancaria' })
  @ApiOkResponse()
  update(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Body() body: SaveTreasuryAccountDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.accounts.update(
      tenant,
      id,
      {
        kind: body.kind,
        name: body.name,
        institutionName: body.institutionName ?? null,
        accountMask: body.accountMask ?? null,
        currencyCode: body.currencyCode ?? 'COP',
        responsibleName: body.responsibleName ?? null,
        directiveId: body.directiveId ?? null,
        isActive: body.isActive,
      },
      ipAddress,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(MANAGE)
  @ApiOperation({ summary: 'Elimina una caja o cuenta sin saldos ni traslados' })
  @ApiNoContentResponse()
  remove(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.accounts.remove(tenant, id, ipAddress);
  }
}

@ApiTags('accounting-setup')
@ApiTenantScope()
@Controller('accounting/opening-balances')
export class OpeningBalancesController {
  constructor(private readonly opening: OpeningBalancesService) {}

  @Get()
  @RequireAnyPermission(...CATALOG_READ_PERMISSIONS)
  @ApiOperation({
    summary:
      'Matriz consolidada de saldos iniciales por fondos/directivas vs cajas y bancos',
  })
  @ApiOkResponse()
  getMatrix(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: YearQueryDto,
  ) {
    return this.opening.getMatrix(tenant, query.year ?? null);
  }

  @Put()
  @RequirePermissions(MANAGE)
  @ApiOperation({
    summary: 'Guarda masivamente saldos iniciales y verifica cuadre contable',
  })
  @ApiOkResponse()
  saveMatrix(
    @CurrentTenant() tenant: TenantContext,
    @Body() body: SaveOpeningBalancesDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.opening.saveMatrix(
      tenant,
      {
        year: body.year,
        effectiveOn: body.effectiveOn ?? null,
        actaReference: body.actaReference ?? null,
        notes: body.notes ?? null,
        source: body.source ?? 'INITIAL_ONBOARDING',
        requireBalanced: body.requireBalanced ?? false,
        funds: body.funds,
        treasuryAccounts: body.treasuryAccounts,
      },
      ipAddress,
    );
  }
}

@ApiTags('accounting-setup')
@ApiTenantScope()
@Controller('accounting/treasury-handovers')
export class TreasuryHandoversController {
  constructor(private readonly handovers: TreasuryHandoversService) {}

  @Get()
  @RequireAnyPermission(...CATALOG_READ_PERMISSIONS)
  @ApiOperation({ summary: 'Actas de empalme de tesorería de la sede' })
  @ApiOkResponse()
  list(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: YearQueryDto,
  ) {
    return this.handovers.list(tenant, query.year ?? null);
  }

  @Post()
  @RequirePermissions(MANAGE)
  @ApiOperation({ summary: 'Crea un acta digital de recepción o empalme' })
  @ApiCreatedResponse()
  create(
    @CurrentTenant() tenant: TenantContext,
    @Body() body: CreateTreasuryHandoverDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.handovers.create(
      tenant,
      {
        year: body.year,
        effectiveOn: body.effectiveOn,
        actaReference: body.actaReference ?? null,
        outgoingTreasurerName: body.outgoingTreasurerName,
        incomingTreasurerName: body.incomingTreasurerName,
        pastorName: body.pastorName ?? null,
        fiscalName: body.fiscalName ?? null,
        notes: body.notes ?? null,
      },
      ipAddress,
    );
  }

  @Patch(':id/sign')
  @RequirePermissions(MANAGE)
  @ApiOperation({ summary: 'Firma un acta de empalme de tesorería' })
  @ApiOkResponse()
  sign(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.handovers.sign(tenant, id, ipAddress);
  }
}

@ApiTags('accounting-setup')
@ApiTenantScope()
@Controller('accounting/internal-transfers')
export class InternalTransfersController {
  constructor(private readonly transfers: InternalTransfersService) {}

  @Get()
  @RequireAnyPermission(...CATALOG_READ_PERMISSIONS)
  @ApiOperation({ summary: 'Transferencias internas TR entre fondos o cajas/bancos' })
  @ApiOkResponse()
  list(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: YearQueryDto,
  ) {
    return this.transfers.list(tenant, query.year ?? null);
  }

  @Post()
  @RequireAnyPermission(MANAGE, AccountingPermissions.cashWrite)
  @ApiOperation({ summary: 'Registra una transferencia interna con comprobante TR' })
  @ApiCreatedResponse()
  create(
    @CurrentTenant() tenant: TenantContext,
    @Body() body: CreateInternalTransferDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.transfers.create(
      tenant,
      {
        postedOn: body.postedOn,
        amount: body.amount,
        fromFundId: body.fromFundId ?? null,
        toFundId: body.toFundId ?? null,
        fromTreasuryAccountId: body.fromTreasuryAccountId ?? null,
        toTreasuryAccountId: body.toTreasuryAccountId ?? null,
        description: body.description,
      },
      ipAddress,
    );
  }

  @Post(':id/void')
  @RequireAnyPermission(MANAGE, AccountingPermissions.cashWrite)
  @ApiOperation({ summary: 'Anula una transferencia interna dentro del periodo abierto' })
  @ApiOkResponse()
  voidTransfer(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Body() body: VoidInternalTransferDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.transfers.voidTransfer(tenant, id, body.reason, ipAddress);
  }
}
