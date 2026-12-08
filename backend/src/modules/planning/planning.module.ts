import { Module } from '@nestjs/common';
import { CONGREGATION_LOOKUP } from '../../common/accounting/congregation-lookup.port.js';
import { PrismaCongregationLookup } from '../../infrastructure/prisma/prisma-congregation-lookup.js';
import { PrismaModule } from '../../infrastructure/prisma/prisma.module.js';
import { PlanningCsvExporter } from './application/export/planning-csv.exporter.js';
import { PlanningIcsExporter } from './application/export/planning-ics.exporter.js';
import { PlanningPdfExporter } from './application/export/planning-pdf.exporter.js';
import { BUDGET_LOOKUP, GOVERNANCE_LOOKUP } from './application/ports/lookups.port.js';
import { PLANNING_READER, PLANNING_WRITER } from './application/ports/planning.repository.port.js';
import { CheckEventConflictsUseCase } from './application/use-cases/check-event-conflicts.use-case.js';
import { GetAnnualCalendarUseCase } from './application/use-cases/get-annual-calendar.use-case.js';
import { ManageAnnualScheduleStatusUseCase } from './application/use-cases/manage-annual-schedule-status.use-case.js';
import { ManageScheduleEventsUseCases } from './application/use-cases/manage-schedule-events.use-cases.js';
import { ManageSpacesUseCases } from './application/use-cases/manage-spaces.use-cases.js';
import { ManageWorkPlansUseCases } from './application/use-cases/manage-work-plans.use-cases.js';
import { ReviewWorkPlanUseCases } from './application/use-cases/review-work-plan.use-cases.js';
import { ConflictEvaluator } from './domain/conflict-rules/conflict-evaluator.js';
import {
  PrismaBudgetLookupAdapter,
  PrismaGovernanceLookupAdapter,
} from './infrastructure/prisma-lookups.adapter.js';
import { PrismaPlanningRepository } from './infrastructure/prisma-planning.repository.js';
import { PlanningController } from './presentation/planning.controller.js';

/** Planeación anual de directivas y Cronograma congregacional de 12 meses. */
@Module({
  imports: [PrismaModule],
  controllers: [PlanningController],
  providers: [
    ConflictEvaluator,
    GetAnnualCalendarUseCase,
    CheckEventConflictsUseCase,
    ManageSpacesUseCases,
    ManageAnnualScheduleStatusUseCase,
    ManageWorkPlansUseCases,
    ReviewWorkPlanUseCases,
    ManageScheduleEventsUseCases,
    PlanningPdfExporter,
    PlanningCsvExporter,
    PlanningIcsExporter,
    PrismaPlanningRepository,
    { provide: PLANNING_READER, useExisting: PrismaPlanningRepository },
    { provide: PLANNING_WRITER, useExisting: PrismaPlanningRepository },
    { provide: GOVERNANCE_LOOKUP, useClass: PrismaGovernanceLookupAdapter },
    { provide: BUDGET_LOOKUP, useClass: PrismaBudgetLookupAdapter },
    { provide: CONGREGATION_LOOKUP, useClass: PrismaCongregationLookup },
  ],
})
export class PlanningModule {}
