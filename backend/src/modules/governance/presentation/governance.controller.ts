import {
  Body,
  Controller,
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
import { DirectiveLifecycleService } from '../application/directive-lifecycle.service.js';
import { DirectiveRolesService } from '../application/directive-roles.service.js';
import { DirectivesService } from '../application/directives.service.js';
import {
  AssignDirectiveMemberDto,
  CloseDirectiveMemberDto,
  CreateDirectiveDto,
  CreateDirectiveHandoverDto,
  CreateDirectiveRoleDto,
  MemberCandidatesQueryDto,
  RenewDirectiveTermDto,
  ReplaceDirectiveMemberDto,
  UpdateDirectiveDto,
} from './governance.dto.js';

const READ_PERMISSIONS = ['directives.read', 'directives.manage'] as const;

@ApiTags('governance')
@ApiTenantScope()
@Controller('governance')
export class GovernanceController {
  constructor(
    private readonly roles: DirectiveRolesService,
    private readonly directives: DirectivesService,
    private readonly lifecycle: DirectiveLifecycleService,
  ) {}

  @Get('directive-roles')
  @RequireAnyPermission(...READ_PERMISSIONS)
  @ApiOperation({ summary: 'Catálogo de cargos de directiva de la denominación' })
  @ApiOkResponse()
  listRoles(@CurrentTenant() tenant: TenantContext) {
    return this.roles.list(tenant);
  }

  @Post('directive-roles')
  @RequirePermissions('directives.manage')
  @ApiOperation({ summary: 'Crea un cargo adicional para directivas' })
  @ApiCreatedResponse()
  createRole(
    @CurrentTenant() tenant: TenantContext,
    @Body() body: CreateDirectiveRoleDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.roles.create(
      tenant,
      {
        code: body.code ?? null,
        name: body.name,
        isExclusive: body.isExclusive,
        displayOrder: body.displayOrder,
      },
      ipAddress,
    );
  }

  @Get('member-candidates')
  @RequireAnyPermission(...READ_PERMISSIONS)
  @ApiOperation({ summary: 'Busca miembros activos de la sede para asignar a directivas' })
  @ApiOkResponse()
  memberCandidates(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: MemberCandidatesQueryDto,
  ) {
    return this.directives.searchMemberCandidates(
      tenant,
      query.q,
      query.limit ?? 10,
    );
  }

  @Get('directives')
  @RequireAnyPermission(...READ_PERMISSIONS)
  @ApiOperation({ summary: 'Lista las directivas, juntas y comités del alcance activo' })
  @ApiOkResponse()
  list(@CurrentTenant() tenant: TenantContext) {
    return this.directives.list(tenant);
  }

  @Post('directives')
  @RequirePermissions('directives.manage')
  @ApiOperation({
    summary:
      'Crea una directiva/comité en la sede y vincula o crea su fondo contable y primera vigencia',
  })
  @ApiCreatedResponse()
  create(
    @CurrentTenant() tenant: TenantContext,
    @Body() body: CreateDirectiveDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.directives.create(
      tenant,
      {
        kind: body.kind,
        name: body.name,
        description: body.description ?? null,
        isActive: body.isActive,
        fundMode: body.fundMode ?? 'CREATE_LOCAL',
        fundId: body.fundId ?? null,
        fundName: body.fundName ?? null,
        openingBalance: body.openingBalance ?? null,
        termLabel: body.termLabel ?? null,
        termStartedOn: body.termStartedOn ?? null,
        electionDate: body.electionDate ?? null,
        actaReference: body.actaReference ?? null,
      },
      ipAddress,
    );
  }

  @Get('directives/:id')
  @RequireAnyPermission(...READ_PERMISSIONS)
  @ApiOperation({ summary: 'Detalle de directiva con vigencias, integrantes e historial de empalmes' })
  @ApiOkResponse()
  getDetail(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
  ) {
    return this.directives.getDetail(tenant, id);
  }

  @Put('directives/:id')
  @RequirePermissions('directives.manage')
  @ApiOperation({ summary: 'Actualiza la directiva, estado y fondo contable vinculado' })
  @ApiOkResponse()
  update(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Body() body: UpdateDirectiveDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.directives.update(
      tenant,
      id,
      {
        kind: body.kind,
        name: body.name,
        description: body.description ?? null,
        isActive: body.isActive,
        fundId: body.fundId ?? null,
        syncFundName: body.syncFundName ?? false,
      },
      ipAddress,
    );
  }

  @Post('directives/:id/terms/renew')
  @RequirePermissions('directives.manage')
  @ApiOperation({
    summary: 'Realiza un relevo de vigencia: cierra la anterior y crea acta de empalme',
  })
  @ApiCreatedResponse()
  renewTerm(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Body() body: RenewDirectiveTermDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.lifecycle.renewTerm(
      tenant,
      id,
      {
        label: body.label,
        startedOn: body.startedOn,
        previousEndedOn: body.previousEndedOn ?? null,
        electionDate: body.electionDate ?? null,
        actaReference: body.actaReference ?? null,
        notes: body.notes ?? null,
        members: (body.members ?? []).map((member) => ({
          memberId: member.memberId,
          roleId: member.roleId,
          startedOn: member.startedOn,
          status: member.status ?? 'ACTIVE',
          changeReason: member.changeReason ?? null,
        })),
        createHandover: body.createHandover ?? true,
        outgoingLeaderName: body.outgoingLeaderName ?? null,
        incomingLeaderName: body.incomingLeaderName ?? null,
        witnessName: body.witnessName ?? null,
        observations: body.observations ?? null,
      },
      ipAddress,
    );
  }

  @Post('directives/:id/terms/:termId/members')
  @RequirePermissions('directives.manage')
  @ApiOperation({ summary: 'Asigna un integrante a una vigencia de directiva' })
  @ApiCreatedResponse()
  assignMember(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Param('termId', PositiveIntPipe) termId: number,
    @Body() body: AssignDirectiveMemberDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.lifecycle.assignMember(
      tenant,
      id,
      termId,
      {
        memberId: body.memberId,
        roleId: body.roleId,
        startedOn: body.startedOn,
        status: body.status ?? 'ACTIVE',
        changeReason: body.changeReason ?? null,
      },
      ipAddress,
    );
  }

  @Post('directives/:id/members/:assignmentId/replace')
  @RequirePermissions('directives.manage')
  @ApiOperation({ summary: 'Reemplaza atómicamente a un integrante conservando trazabilidad' })
  @ApiCreatedResponse()
  replaceMember(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Param('assignmentId', PositiveIntPipe) assignmentId: number,
    @Body() body: ReplaceDirectiveMemberDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.lifecycle.replaceMember(
      tenant,
      id,
      assignmentId,
      {
        incomingMemberId: body.incomingMemberId,
        endedOn: body.endedOn,
        startedOn: body.startedOn,
        outgoingStatus: body.outgoingStatus ?? 'REPLACED',
        incomingStatus: body.incomingStatus ?? 'ACTIVE',
        changeReason: body.changeReason,
      },
      ipAddress,
    );
  }

  @Post('directives/:id/members/:assignmentId/close')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('directives.manage')
  @ApiOperation({ summary: 'Registra el retiro de un integrante de directiva' })
  @ApiNoContentResponse()
  closeMember(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Param('assignmentId', PositiveIntPipe) assignmentId: number,
    @Body() body: CloseDirectiveMemberDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.lifecycle.closeMember(
      tenant,
      id,
      assignmentId,
      {
        endedOn: body.endedOn,
        status: body.status ?? 'RESIGNED',
        changeReason: body.changeReason,
      },
      ipAddress,
    );
  }

  @Get('directives/:id/handovers')
  @RequireAnyPermission(...READ_PERMISSIONS)
  @ApiOperation({ summary: 'Lista las actas de empalme de una directiva' })
  @ApiOkResponse()
  listHandovers(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
  ) {
    return this.lifecycle.listHandovers(tenant, id);
  }

  @Post('directives/:id/handovers')
  @RequirePermissions('directives.manage')
  @ApiOperation({ summary: 'Crea un acta de empalme entre vigencias de la directiva' })
  @ApiCreatedResponse()
  createHandover(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Body() body: CreateDirectiveHandoverDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.lifecycle.createHandover(
      tenant,
      id,
      {
        outgoingTermId: body.outgoingTermId ?? null,
        incomingTermId: body.incomingTermId,
        handoverDate: body.handoverDate,
        deliveredBalance: body.deliveredBalance ?? null,
        outgoingLeaderName: body.outgoingLeaderName ?? null,
        incomingLeaderName: body.incomingLeaderName ?? null,
        witnessName: body.witnessName ?? null,
        observations: body.observations ?? null,
      },
      ipAddress,
    );
  }

  @Patch('directives/:id/handovers/:handoverId/sign')
  @RequirePermissions('directives.manage')
  @ApiOperation({ summary: 'Marca como firmada un acta de empalme de directiva' })
  @ApiOkResponse()
  signHandover(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Param('handoverId', PositiveIntPipe) handoverId: number,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.lifecycle.signHandover(tenant, id, handoverId, ipAddress);
  }
}
