import { ConflictDomainException } from '../../../common/errors/domain.exception.js';
import type {
  AnnualScheduleStatusValue,
  WorkPlanItemStatusValue,
  WorkPlanStatusValue,
} from './planning.models.js';

const ANNUAL_SCHEDULE_TRANSITIONS: Readonly<
  Record<AnnualScheduleStatusValue, readonly AnnualScheduleStatusValue[]>
> = {
  DRAFT: ['IN_REVIEW'],
  IN_REVIEW: ['DRAFT', 'APPROVED'],
  APPROVED: ['IN_REVIEW', 'PUBLISHED'],
  PUBLISHED: ['IN_REVIEW', 'CLOSED'],
  CLOSED: [],
};

const WORK_PLAN_TRANSITIONS: Readonly<
  Record<WorkPlanStatusValue, readonly WorkPlanStatusValue[]>
> = {
  DRAFT: ['PENDING_REVIEW'],
  PENDING_REVIEW: ['UNDER_REVIEW', 'CHANGES_REQUESTED', 'REVIEWED'],
  UNDER_REVIEW: ['CHANGES_REQUESTED', 'REVIEWED'],
  CHANGES_REQUESTED: ['PENDING_REVIEW'],
  REVIEWED: ['UNDER_REVIEW', 'CLOSED'],
  CLOSED: [],
};

const WORK_PLAN_ITEM_EDITABLE_STATUSES: ReadonlySet<WorkPlanItemStatusValue> =
  new Set(['PROPOSED', 'ADJUSTMENT_REQUESTED']);

const WORK_PLAN_EDITABLE_STATUSES: ReadonlySet<WorkPlanStatusValue> = new Set([
  'DRAFT',
  'CHANGES_REQUESTED',
]);

const WORK_PLAN_REVIEWABLE_STATUSES: ReadonlySet<WorkPlanStatusValue> = new Set(
  ['PENDING_REVIEW', 'UNDER_REVIEW'],
);

export function assertAnnualScheduleTransition(
  current: AnnualScheduleStatusValue,
  target: AnnualScheduleStatusValue,
): void {
  if (current === 'CLOSED') {
    throw new ConflictDomainException(
      'El cronograma anual está cerrado y es de solo lectura.',
      'SCHEDULE_CLOSED',
    );
  }
  if (!ANNUAL_SCHEDULE_TRANSITIONS[current].includes(target)) {
    throw new ConflictDomainException(
      `No se puede cambiar el cronograma de ${current} a ${target}.`,
      'INVALID_SCHEDULE_TRANSITION',
    );
  }
}

export function assertScheduleNotClosed(status: AnnualScheduleStatusValue): void {
  if (status === 'CLOSED') {
    throw new ConflictDomainException(
      'El cronograma anual está cerrado y no admite cambios.',
      'SCHEDULE_CLOSED',
    );
  }
}

export function assertWorkPlanTransition(
  current: WorkPlanStatusValue,
  target: WorkPlanStatusValue,
): void {
  if (current === 'CLOSED') {
    throw new ConflictDomainException(
      'El plan de trabajo pertenece a una vigencia cerrada.',
      'INVALID_PLAN_TRANSITION',
    );
  }
  if (!WORK_PLAN_TRANSITIONS[current].includes(target)) {
    throw new ConflictDomainException(
      `No es válido pasar el plan de trabajo de ${current} a ${target}.`,
      'INVALID_PLAN_TRANSITION',
    );
  }
}

export function assertWorkPlanEditable(status: WorkPlanStatusValue): void {
  if (!WORK_PLAN_EDITABLE_STATUSES.has(status)) {
    throw new ConflictDomainException(
      'Solo puedes cargar o modificar ítems mientras el plan está en borrador o con ajustes solicitados.',
      'INVALID_PLAN_TRANSITION',
    );
  }
}

export function assertWorkPlanReviewable(status: WorkPlanStatusValue): void {
  if (!WORK_PLAN_REVIEWABLE_STATUSES.has(status)) {
    throw new ConflictDomainException(
      'Solo se pueden decidir ítems de un plan radicado para Junta Local (PENDING_REVIEW o UNDER_REVIEW).',
      'INVALID_PLAN_TRANSITION',
    );
  }
}

export function assertWorkPlanItemEditable(
  status: WorkPlanItemStatusValue,
): void {
  if (!WORK_PLAN_ITEM_EDITABLE_STATUSES.has(status)) {
    throw new ConflictDomainException(
      'Solo pueden editarse o eliminarse actividades en estado Propuesta o Ajuste solicitado.',
      'INVALID_PLAN_TRANSITION',
    );
  }
}
