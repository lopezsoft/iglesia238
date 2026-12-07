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
  Res,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import {
  sendCsv,
  sendIcs,
  sendPdf,
} from '../../../common/http/document-response.js';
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
import { bogotaYearOf } from '../../../common/time/bogota-time.js';
import { PlanningCsvExporter } from '../application/export/planning-csv.exporter.js';
import { PlanningIcsExporter } from '../application/export/planning-ics.exporter.js';
import { PlanningPdfExporter } from '../application/export/planning-pdf.exporter.js';
import { CheckEventConflictsUseCase } from '../application/use-cases/check-event-conflicts.use-case.js';
import { GetAnnualCalendarUseCase } from '../application/use-cases/get-annual-calendar.use-case.js';
import { ManageAnnualScheduleStatusUseCase } from '../application/use-cases/manage-annual-schedule-status.use-case.js';
import { ManageScheduleEventsUseCases } from '../application/use-cases/manage-schedule-events.use-cases.js';
import { ManageSpacesUseCases } from '../application/use-cases/manage-spaces.use-cases.js';
import { ManageWorkPlansUseCases } from '../application/use-cases/manage-work-plans.use-cases.js';
import { ReviewWorkPlanUseCases } from '../application/use-cases/review-work-plan.use-cases.js';
import {
  BatchWorkPlanItemsDto,
  CancelScheduleEventDto,
  ChangeScheduleStatusDto,
  CheckEventConflictsDto,
  CopyScheduleDto,
  ImportWorkPlanCsvDto,
  ListPlanningEventsQueryDto,
  MoveScheduleEventDto,
  PlanningExportQueryDto,
  PlanningYearQueryDto,
  RecordWorkPlanDecisionsDto,
  SaveScheduleEventDto,
  SaveSpaceDto,
  SaveWorkPlanItemDto,
  ScheduleApprovedItemDto,
  UpdateSpaceDto,
  UpsertWorkPlanDto,
} from './planning.dto.js';

@ApiTags('planning')
@ApiTenantScope()
@Controller('planning')
export class PlanningController {
  constructor(
    private readonly calendar: GetAnnualCalendarUseCase,
    private readonly conflicts: CheckEventConflictsUseCase,
    private readonly spaces: ManageSpacesUseCases,
    private readonly scheduleStatus: ManageAnnualScheduleStatusUseCase,
    private readonly workPlans: ManageWorkPlansUseCases,
    private readonly reviews: ReviewWorkPlanUseCases,
    private readonly events: ManageScheduleEventsUseCases,
    private readonly pdfExporter: PlanningPdfExporter,
    private readonly csvExporter: PlanningCsvExporter,
    private readonly icsExporter: PlanningIcsExporter,
  ) {}

  private defaultYear(year?: number): number {
    return year ?? bogotaYearOf(new Date());
  }

  // ---------- Cronograma anual y calendario consolidado ----------

  @Get('overview')
  @RequirePermissions('planning.read')
  @ApiOperation({
    summary:
      'Vista consolidada del Cronograma Anual (12 meses), espacios, planes de trabajo y eventos',
  })
  @ApiOkResponse()
  overview(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: PlanningYearQueryDto,
  ) {
    return this.calendar.getOverview(tenant, query.year ?? null);
  }

  @Get('events')
  @RequirePermissions('planning.read')
  @ApiOperation({ summary: 'Lista eventos filtrados del cronograma anual' })
  @ApiOkResponse()
  listEvents(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: ListPlanningEventsQueryDto,
  ) {
    return this.calendar.listEvents(tenant, {
      year: this.defaultYear(query.year),
      from: query.from,
      to: query.to,
      directiveId: query.directiveId,
      spaceId: query.spaceId,
      status: query.status,
    });
  }

  @Post('events/check-conflicts')
  @HttpCode(HttpStatus.OK)
  @RequireAnyPermission('planning.read', 'planning.manage')
  @ApiOperation({
    summary:
      'Simulación dry-run: detecta duplicados (BLOCKING) y simultaneidades (WARNING)',
  })
  @ApiOkResponse()
  checkConflicts(
    @CurrentTenant() tenant: TenantContext,
    @Body() body: CheckEventConflictsDto,
  ) {
    return this.conflicts.execute(tenant, {
      year: body.year,
      excludeEventId: body.excludeEventId ?? null,
      directiveId: body.directiveId,
      title: body.title,
      scope: body.scope,
      startsOn: body.startsOn,
      endsOn: body.endsOn,
      isAllDay: body.isAllDay,
      startMinute: body.startMinute ?? null,
      endMinute: body.endMinute ?? null,
      spaceId: body.spaceId ?? null,
      responsibleMemberId: body.responsibleMemberId ?? null,
      recurrence: body.recurrence,
      recurrenceCount: body.recurrenceCount,
    });
  }

  @Get('events/annual.pdf')
  @RequirePermissions('planning.read')
  @ApiProduces('application/pdf')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  async annualPdf(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: PlanningExportQueryDto,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<StreamableFile> {
    const file = await this.pdfExporter.annualPdf(
      tenant,
      this.defaultYear(query.year),
      query.directiveId ?? null,
    );
    return sendPdf(reply, file);
  }

  @Get('events/monthly.pdf')
  @RequirePermissions('planning.read')
  @ApiProduces('application/pdf')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  async monthlyPdf(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: PlanningExportQueryDto,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<StreamableFile> {
    const file = await this.pdfExporter.monthlyPdf(
      tenant,
      this.defaultYear(query.year),
      query.month ?? 1,
      query.directiveId ?? null,
    );
    return sendPdf(reply, file);
  }

  @Get('events/schedule.csv')
  @RequirePermissions('planning.read')
  @ApiProduces('text/csv')
  @ApiOkResponse({ type: String })
  async scheduleCsv(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: PlanningExportQueryDto,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<string> {
    const file = await this.csvExporter.annualCsv(
      tenant,
      this.defaultYear(query.year),
      query.directiveId ?? null,
    );
    return sendCsv(reply, file);
  }

  @Get('events/calendar.ics')
  @RequirePermissions('planning.read')
  @ApiProduces('text/calendar')
  @ApiOkResponse({ type: String })
  async calendarIcs(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: PlanningExportQueryDto,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<string> {
    const file = await this.icsExporter.annualIcs(
      tenant,
      this.defaultYear(query.year),
      query.directiveId ?? null,
    );
    return sendIcs(reply, file);
  }

  @Get('events/:id')
  @RequirePermissions('planning.read')
  @ApiOperation({ summary: 'Detalle completo de evento y revisiones' })
  @ApiOkResponse()
  eventDetail(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
  ) {
    return this.calendar.getEventDetail(tenant, id);
  }

  @Post('events')
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Programa un evento o serie recurrente' })
  @ApiCreatedResponse()
  createEvent(
    @CurrentTenant() tenant: TenantContext,
    @Body() body: SaveScheduleEventDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.events.create(tenant, body, ipAddress);
  }

  @Put('events/:id')
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Actualiza los datos de un evento' })
  @ApiOkResponse()
  updateEvent(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Body() body: SaveScheduleEventDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.events.update(tenant, id, body, ipAddress);
  }

  @Patch('events/:id/move')
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Reprograma fecha, horario o espacio con revisión' })
  @ApiOkResponse()
  moveEvent(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Body() body: MoveScheduleEventDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.events.move(tenant, id, body, ipAddress);
  }

  @Post('events/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Cancela un evento liberando la huella activa' })
  @ApiOkResponse()
  cancelEvent(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Body() body: CancelScheduleEventDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.events.cancel(tenant, id, body.reason, ipAddress);
  }

  @Post('schedules/copy')
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Copia eventos base desde otro año como TENTATIVE' })
  @ApiCreatedResponse()
  copySchedule(
    @CurrentTenant() tenant: TenantContext,
    @Body() body: CopyScheduleDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.scheduleStatus.copyFromYear(
      tenant,
      body.sourceYear,
      body.targetYear,
      ipAddress,
    );
  }

  @Patch('schedules/:year/status')
  @RequireAnyPermission('planning.approve', 'planning.manage')
  @ApiOperation({ summary: 'Transiciona estado del cronograma anual' })
  @ApiOkResponse()
  changeScheduleStatus(
    @CurrentTenant() tenant: TenantContext,
    @Param('year', PositiveIntPipe) year: number,
    @Body() body: ChangeScheduleStatusDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.scheduleStatus.changeStatus(tenant, year, body, ipAddress);
  }

  // ---------- Planes de trabajo cargados por Secretaría y Revisión Junta ----------

  @Get('work-plans')
  @RequirePermissions('planning.read')
  @ApiOperation({ summary: 'Lista planes de trabajo de directivas del año' })
  @ApiOkResponse()
  listWorkPlans(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: PlanningYearQueryDto,
  ) {
    return this.workPlans.list(tenant, query.year ?? null);
  }

  @Get('work-plans/review-queue')
  @RequireAnyPermission('planning.approve', 'planning.manage')
  @ApiOperation({ summary: 'Bandeja de Junta Local con advertencias de cruce' })
  @ApiOkResponse()
  reviewQueue(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: PlanningYearQueryDto,
  ) {
    return this.reviews.getReviewQueue(tenant, query.year ?? null);
  }

  @Get('work-plans/import-template.csv')
  @RequirePermissions('planning.manage')
  @ApiProduces('text/csv')
  @ApiOkResponse({ type: String })
  importTemplateCsv(
    @Res({ passthrough: true }) reply: FastifyReply,
  ): string {
    return sendCsv(reply, this.workPlans.buildImportTemplateCsv());
  }

  @Post('work-plans/items/:itemId/schedule')
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Agenda en calendario un ítem APPROVED del plan' })
  @ApiCreatedResponse()
  scheduleApprovedItem(
    @CurrentTenant() tenant: TenantContext,
    @Param('itemId', PositiveIntPipe) itemId: number,
    @Body() body: ScheduleApprovedItemDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.reviews.scheduleApprovedItem(tenant, itemId, body, ipAddress);
  }

  @Post('work-plans')
  @RequirePermissions('planning.manage')
  @ApiOperation({
    summary: 'Crea o actualiza cabecera de recepción del plan de una directiva',
  })
  @ApiCreatedResponse()
  upsertWorkPlan(
    @CurrentTenant() tenant: TenantContext,
    @Body() body: UpsertWorkPlanDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.workPlans.upsertWorkPlan(tenant, body, ipAddress);
  }

  @Get('work-plans/:id')
  @RequirePermissions('planning.read')
  @ApiOperation({ summary: 'Detalle completo del plan de trabajo' })
  @ApiOkResponse()
  workPlanDetail(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
  ) {
    return this.workPlans.getDetail(tenant, id);
  }

  @Post('work-plans/:id/items')
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Agrega una actividad al plan de trabajo' })
  @ApiCreatedResponse()
  addWorkPlanItem(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Body() body: SaveWorkPlanItemDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.workPlans.addItem(tenant, id, body, ipAddress);
  }

  @Post('work-plans/:id/items/batch')
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Carga rápida en lote de actividades al plan' })
  @ApiCreatedResponse()
  addWorkPlanItemsBatch(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Body() body: BatchWorkPlanItemsDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.workPlans.addItemsBatch(tenant, id, body.items, ipAddress);
  }

  @Post('work-plans/:id/items/import')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Importa actividades desde CSV/TSV de plantilla' })
  @ApiOkResponse()
  importWorkPlanCsv(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Body() body: ImportWorkPlanCsvDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.workPlans.importItemsCsv(tenant, id, body.csvText, ipAddress);
  }

  @Put('work-plans/:id/items/:itemId')
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Actualiza una actividad en borrador o ajuste' })
  @ApiOkResponse()
  updateWorkPlanItem(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Param('itemId', PositiveIntPipe) itemId: number,
    @Body() body: SaveWorkPlanItemDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.workPlans.updateItem(tenant, id, itemId, body, ipAddress);
  }

  @Delete('work-plans/:id/items/:itemId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Elimina una actividad en borrador o ajuste' })
  @ApiNoContentResponse()
  deleteWorkPlanItem(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Param('itemId', PositiveIntPipe) itemId: number,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.workPlans.deleteItem(tenant, id, itemId, ipAddress);
  }

  @Post('work-plans/:id/submit')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Radica el plan para revisión de Junta Local' })
  @ApiOkResponse()
  submitWorkPlan(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.workPlans.submitForReview(tenant, id, ipAddress);
  }

  @Post('work-plans/:id/decisions')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('planning.approve')
  @ApiOperation({
    summary:
      'Emite decisiones de Junta Local sobre ítems del plan y agenda opcionalmente',
  })
  @ApiOkResponse()
  recordWorkPlanDecisions(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Body() body: RecordWorkPlanDecisionsDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.reviews.recordDecisions(tenant, id, body, ipAddress);
  }

  // ---------- Espacios físicos de la sede ----------

  @Get('spaces')
  @RequirePermissions('planning.read')
  @ApiOperation({ summary: 'Lista espacios físicos de la sede' })
  @ApiOkResponse()
  listSpaces(@CurrentTenant() tenant: TenantContext) {
    return this.spaces.list(tenant);
  }

  @Post('spaces')
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Crea un espacio físico de la sede' })
  @ApiCreatedResponse()
  createSpace(
    @CurrentTenant() tenant: TenantContext,
    @Body() body: SaveSpaceDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.spaces.create(tenant, body, ipAddress);
  }

  @Put('spaces/:id')
  @RequirePermissions('planning.manage')
  @ApiOperation({ summary: 'Actualiza un espacio físico de la sede' })
  @ApiOkResponse()
  updateSpace(
    @CurrentTenant() tenant: TenantContext,
    @Param('id', PositiveIntPipe) id: number,
    @Body() body: UpdateSpaceDto,
    @ClientIp() ipAddress: string | null,
  ) {
    return this.spaces.update(tenant, id, body, ipAddress);
  }
}
