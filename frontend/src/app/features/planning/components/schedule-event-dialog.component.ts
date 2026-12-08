import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { DomainError, userMessage } from '../../../core/errors/domain-error';
import { bogotaTodayIso } from '../../../core/time/bogota-date';
import { DialogComponent } from '../../../shared/ui/dialog.component';
import { IconComponent } from '../../../shared/ui/icon.component';
import { SearchableSelectComponent, SearchableSelectOption } from '../../../shared/ui/searchable-select.component';
import {
  BudgetLineRef,
  CheckConflictsResult,
  ConflictFinding,
  CongregationSpace,
  DirectiveRef,
  MemberRef,
  RecurrencePattern,
  ScheduleEvent,
  ScheduleEventCategory,
  ScheduleEventScope,
  ScheduleEventStatus,
} from '../data/planning.models';
import { PlanningRepository } from '../data/planning.repository';
import { addDaysIso, dayIndexOfIso } from '../data/calendar-grid.helper';
import {
  CATEGORY_OPTIONS,
  EDITABLE_EVENT_STATUS_OPTIONS,
  extractConflictWarnings,
  minuteToTimeString,
  nullableText,
  RECURRENCE_OPTIONS,
  SCOPE_OPTIONS,
  timeStringToMinute,
} from '../data/planning-ui.helper';

/** Create, edit, or reschedule an annual calendar activity with duplicate blocking and simultaneous-event warnings. */
@Component({
  selector: 'app-schedule-event-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, IconComponent, ReactiveFormsModule, SearchableSelectComponent],
  styles: `
    @use 'tokens' as *;
    @use 'mixins' as *;

    .dialog-banner {
      display: flex;
      flex-direction: column;
      gap: $space-2;
      padding: $space-3;
      border-radius: $radius-control;
      border: 1px solid $color-border;
      font-size: $font-size-xs;

      &--warning {
        background: $color-warning-soft;
        border-color: color-mix(in srgb, #{$color-warning} 35%, transparent);
        color: $color-ink;
      }

      &--danger {
        background: $color-danger-soft;
        border-color: $color-danger-border;
        color: $color-ink;
      }

      &--ok {
        background: $color-success-soft;
        border-color: color-mix(in srgb, #{$color-success} 35%, transparent);
        color: $color-ink;
      }
    }

    .dialog-banner__title {
      display: flex;
      align-items: center;
      gap: $space-2;
      font-weight: $font-weight-bold;
    }

    .dialog-banner__list {
      margin: 0;
      padding-left: $space-4;
      display: flex;
      flex-direction: column;
      gap: $space-1;
    }

    .suggestions-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: $space-2;
      margin-top: $space-1;
    }

    .ack-box {
      display: flex;
      flex-direction: column;
      gap: $space-2;
      padding: $space-3;
      border-radius: $radius-control;
      border: 1px solid color-mix(in srgb, #{$color-warning} 35%, transparent);
      background: $color-surface-2;
    }

    .form-grid-3 {
      display: grid;
      grid-template-columns: 1fr;
      gap: $space-3;

      @include from($breakpoint-sm) {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
    }
  `,
  template: `
    <app-dialog [(open)]="open" [title]="dialogTitle()" variant="wide">
      <form id="schedule-event-form" class="stack" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        @if (mode() !== 'move') {
          <div class="form-grid">
            <div class="field">
              <label for="ev-directive">Directiva o comité *</label>
              <app-searchable-select
                selectId="ev-directive"
                [options]="directiveOptions()"
                formControlName="directiveId"
                placeholder="Selecciona directiva"
                (valueChange)="runConflictCheck()"
              />
            </div>

            <div class="field">
              <label for="ev-title">Nombre de la actividad *</label>
              <input
                id="ev-title"
                class="input"
                type="text"
                maxlength="160"
                formControlName="title"
                placeholder="Ej. Vigilia de Jóvenes / Culto de Damas"
                (blur)="runConflictCheck()"
              />
              @if (form.controls.title.touched && form.controls.title.invalid) {
                <span class="field__error">Escribe un título entre 2 y 160 caracteres.</span>
              }
            </div>
          </div>

          <div class="form-grid-3">
            <div class="field">
              <label for="ev-category">Categoría</label>
              <app-searchable-select selectId="ev-category" [options]="categoryOptions" formControlName="category" />
            </div>

            <div class="field">
              <label for="ev-scope">Alcance</label>
              <app-searchable-select
                selectId="ev-scope"
                [options]="scopeOptions"
                formControlName="scope"
                (valueChange)="runConflictCheck()"
              />
            </div>

            <div class="field">
              <label for="ev-status">Estado</label>
              <app-searchable-select selectId="ev-status" [options]="statusOptions" formControlName="status" />
            </div>
          </div>
        } @else {
          <div class="dialog-banner">
            <span class="dialog-banner__title">
              Reprogramando: {{ event()?.directiveName }} · {{ event()?.title }}
            </span>
            <span class="text-small text-muted">
              El cambio de fecha u horario genera una revisión trazable en el historial del evento.
            </span>
          </div>
        }

        <div class="form-grid">
          <div class="field">
            <label for="ev-starts-on">Fecha de inicio *</label>
            <input
              id="ev-starts-on"
              class="input"
              type="date"
              formControlName="startsOn"
              (change)="syncEndDateAndCheck()"
            />
          </div>

          <div class="field">
            <label for="ev-ends-on">Fecha de finalización *</label>
            <input
              id="ev-ends-on"
              class="input"
              type="date"
              formControlName="endsOn"
              (change)="runConflictCheck()"
            />
          </div>
        </div>

        <div class="cluster">
          <label class="checkbox" for="ev-all-day">
            <input id="ev-all-day" type="checkbox" formControlName="isAllDay" (change)="runConflictCheck()" />
            <span>Actividad de todo el día</span>
          </label>

          <button
            type="button"
            class="btn btn--secondary btn--sm"
            [disabled]="checking()"
            (click)="runConflictCheck()"
          >
            <app-icon name="refresh" [size]="14" />
            {{ checking() ? 'Verificando cruces…' : 'Verificar cruces' }}
          </button>
        </div>

        @if (!form.controls.isAllDay.value) {
          <div class="form-grid">
            <div class="field">
              <label for="ev-start-time">Hora de inicio</label>
              <input
                id="ev-start-time"
                class="input"
                type="time"
                formControlName="startTime"
                (change)="runConflictCheck()"
              />
            </div>

            <div class="field">
              <label for="ev-end-time">Hora de fin</label>
              <input
                id="ev-end-time"
                class="input"
                type="time"
                formControlName="endTime"
                (change)="runConflictCheck()"
              />
            </div>
          </div>
        }

        <div class="form-grid">
          <div class="field">
            <label for="ev-space">Espacio o recinto</label>
            <app-searchable-select
              selectId="ev-space"
              [options]="spaceOptions()"
              formControlName="spaceId"
              [clearable]="true"
              placeholder="Sin espacio asignado"
              (valueChange)="runConflictCheck()"
            />
          </div>

          @if (mode() !== 'move') {
            <div class="field">
              <label for="ev-responsible">Responsable operativo</label>
              <app-searchable-select
                selectId="ev-responsible"
                [options]="memberOptions()"
                formControlName="responsibleMemberId"
                [clearable]="true"
                placeholder="Sin responsable asignado"
                (valueChange)="runConflictCheck()"
              />
            </div>
          } @else {
            <div class="field">
              <label for="ev-move-reason">Motivo de la reprogramación *</label>
              <input
                id="ev-move-reason"
                class="input"
                type="text"
                maxlength="255"
                formControlName="reason"
                placeholder="Ej. Ajuste por campaña distrital confirmada"
              />
              @if (form.controls.reason.touched && form.controls.reason.invalid) {
                <span class="field__error">Indica un motivo de al menos 3 caracteres.</span>
              }
            </div>
          }
        </div>

        @if (mode() !== 'move') {
          <div class="form-grid">
            <div class="field">
              <label for="ev-external-location">Lugar externo (si aplica)</label>
              <input
                id="ev-external-location"
                class="input"
                type="text"
                maxlength="160"
                formControlName="externalLocation"
                placeholder="Ej. Finca El Encuentro / Parque Central"
              />
            </div>

            <div class="field">
              <label for="ev-budget-line">Partida presupuestal (opcional)</label>
              <app-searchable-select
                selectId="ev-budget-line"
                [options]="budgetOptions()"
                formControlName="budgetLineId"
                [clearable]="true"
                placeholder="Sin partida vinculada"
              />
            </div>
          </div>

          @if (mode() === 'create') {
            <div class="form-grid">
              <div class="field">
                <label for="ev-recurrence">Recurrencia en la vigencia {{ year() }}</label>
                <app-searchable-select
                  selectId="ev-recurrence"
                  [options]="recurrenceOptions"
                  formControlName="recurrence"
                  (valueChange)="runConflictCheck()"
                />
              </div>

              @if (form.controls.recurrence.value !== 'NONE') {
                <div class="field">
                  <label for="ev-recurrence-count">Número de ocurrencias</label>
                  <input
                    id="ev-recurrence-count"
                    class="input"
                    type="number"
                    min="2"
                    max="24"
                    formControlName="recurrenceCount"
                    (change)="runConflictCheck()"
                  />
                </div>
              }
            </div>
          }

          <div class="field">
            <label for="ev-description">Observaciones / detalles de la actividad</label>
            <textarea
              id="ev-description"
              class="textarea"
              rows="2"
              maxlength="1000"
              formControlName="description"
              placeholder="Notas logísticas, público objetivo o coordinación necesaria"
            ></textarea>
          </div>
        }

        @if (blockingFindings().length > 0) {
          <div class="dialog-banner dialog-banner--danger" role="alert">
            <span class="dialog-banner__title">
              <app-icon name="alert" [size]="16" />
              Duplicidad detectada (bloqueante)
            </span>
            <ul class="dialog-banner__list">
              @for (finding of blockingFindings(); track $index) {
                <li>{{ finding.message }}</li>
              }
            </ul>
            @if (suggestedDates().length > 0) {
              <div class="suggestions-row">
                <span class="text-small text-muted">Fechas sugeridas sin cruces:</span>
                @for (alt of suggestedDates(); track alt.startsOn) {
                  <button type="button" class="btn btn--secondary btn--sm" (click)="applySuggestedDate(alt.startsOn, alt.endsOn)">
                    {{ alt.startsOn }}
                  </button>
                }
              </div>
            }
          </div>
        } @else if (warningFindings().length > 0) {
          <div class="dialog-banner dialog-banner--warning" role="status">
            <span class="dialog-banner__title">
              <app-icon name="alert" [size]="16" />
              Advertencias de simultaneidad ({{ warningFindings().length }}) — permitidas con confirmación
            </span>
            <ul class="dialog-banner__list">
              @for (finding of warningFindings(); track $index) {
                <li>
                  <strong>{{ finding.conflictingDirectiveName }}</strong>: {{ finding.conflictingEventTitle }}
                  ({{ finding.conflictingStartsOn }} · {{ finding.conflictingTimeRange }}) — {{ finding.message }}
                </li>
              }
            </ul>
            @if (suggestedDates().length > 0) {
              <div class="suggestions-row">
                <span class="text-small text-muted">Fechas alternativas libres:</span>
                @for (alt of suggestedDates(); track alt.startsOn) {
                  <button type="button" class="btn btn--secondary btn--sm" (click)="applySuggestedDate(alt.startsOn, alt.endsOn)">
                    {{ alt.startsOn }}
                  </button>
                }
              </div>
            }
          </div>

          <div class="ack-box">
            <label class="checkbox" for="ev-ack-warnings">
              <input id="ev-ack-warnings" type="checkbox" formControlName="acknowledgeWarnings" />
              <span>Confirmo que estos eventos pueden realizarse en simultáneo (evento con advertencia)</span>
            </label>

            <div class="field">
              <label for="ev-conflict-note">Nota operativa de simultaneidad (opcional)</label>
              <input
                id="ev-conflict-note"
                class="input"
                type="text"
                maxlength="500"
                formControlName="conflictNote"
                placeholder="Ej. Jóvenes usa Salón de Clases mientras Damas usa Templo Principal"
              />
            </div>
          </div>
        } @else if (conflictCheckResult() && conflictCheckResult()!.severity === 'NONE') {
          <div class="dialog-banner dialog-banner--ok">
            <span class="dialog-banner__title">
              <app-icon name="check" [size]="16" />
              Sin cruces ni duplicidades detectadas ({{ conflictCheckResult()!.occurrenceCount }} ocurrencia(s)).
            </span>
          </div>
        }

        @if (error()) {
          <div class="alert alert--danger" role="alert">{{ error() }}</div>
        }
      </form>

      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cancelar</button>
        <button
          type="submit"
          form="schedule-event-form"
          class="btn btn--primary"
          [disabled]="pending() || blockingFindings().length > 0"
        >
          {{ submitLabel() }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class ScheduleEventDialogComponent {
  private readonly repository = inject(PlanningRepository);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly open = model(false);
  readonly mode = input<'create' | 'edit' | 'move'>('create');
  readonly year = input.required<number>();
  readonly event = input<ScheduleEvent | null>(null);
  readonly initialDirectiveId = input<number | null>(null);
  readonly initialDateIso = input<string | null>(null);
  readonly initialStartMinute = input<number | null>(null);
  readonly initialEndMinute = input<number | null>(null);
  readonly directives = input.required<readonly DirectiveRef[]>();
  readonly spaces = input.required<readonly CongregationSpace[]>();
  readonly members = input.required<readonly MemberRef[]>();
  readonly budgetLines = input.required<readonly BudgetLineRef[]>();

  readonly saved = output<readonly ScheduleEvent[]>();

  protected readonly categoryOptions = CATEGORY_OPTIONS;
  protected readonly scopeOptions = SCOPE_OPTIONS;
  protected readonly statusOptions = EDITABLE_EVENT_STATUS_OPTIONS;
  protected readonly recurrenceOptions = RECURRENCE_OPTIONS;

  protected readonly pending = signal(false);
  protected readonly checking = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly conflictCheckResult = signal<CheckConflictsResult | null>(null);
  protected readonly serverWarnings = signal<readonly ConflictFinding[]>([]);

  protected readonly directiveOptions = computed<SearchableSelectOption<number>[]>(() =>
    this.directives().map((d) => ({ value: d.id, label: d.name })),
  );

  protected readonly spaceOptions = computed<SearchableSelectOption<number | null>[]>(() =>
    this.spaces()
      .filter((s) => s.isActive || s.id === this.event()?.spaceId)
      .map((s) => ({
        value: s.id,
        label: s.isExclusive ? `${s.name} (exclusivo)` : s.name,
      })),
  );

  protected readonly memberOptions = computed<SearchableSelectOption<number | null>[]>(() =>
    this.members().map((m) => ({ value: m.id, label: m.fullName })),
  );

  protected readonly budgetOptions = computed<SearchableSelectOption<number | null>[]>(() =>
    this.budgetLines().map((b) => ({
      value: b.id,
      label: `${b.fundName} · ${b.accountCode} ${b.accountName}`,
    })),
  );

  protected readonly blockingFindings = computed<readonly ConflictFinding[]>(
    () => this.conflictCheckResult()?.blocking ?? [],
  );

  protected readonly warningFindings = computed<readonly ConflictFinding[]>(() => {
    const server = this.serverWarnings();
    if (server.length > 0) {
      return server;
    }
    return this.conflictCheckResult()?.warnings ?? [];
  });

  protected readonly suggestedDates = computed(
    () => this.conflictCheckResult()?.suggestedDates ?? [],
  );

  protected readonly dialogTitle = computed(() => {
    if (this.mode() === 'edit') return 'Editar actividad del cronograma';
    if (this.mode() === 'move') return 'Reprogramar / mover actividad';
    return 'Nueva actividad en el cronograma';
  });

  protected readonly submitLabel = computed(() => {
    if (this.pending()) return 'Guardando…';
    if (this.mode() === 'move') return 'Confirmar reprogramación';
    if (this.mode() === 'edit') return 'Guardar cambios';
    return 'Programar actividad';
  });

  protected readonly form = this.fb.group({
    directiveId: [0, [Validators.required, Validators.min(1)]],
    title: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(160)]],
    category: ['SPECIAL_SERVICE' as ScheduleEventCategory],
    scope: ['CONGREGATION_WIDE' as ScheduleEventScope],
    status: ['CONFIRMED' as Exclude<ScheduleEventStatus, 'CANCELLED'>],
    startsOn: [bogotaTodayIso(), [Validators.required]],
    endsOn: [bogotaTodayIso(), [Validators.required]],
    isAllDay: [false],
    startTime: ['19:00'],
    endTime: ['21:00'],
    spaceId: [null as number | null],
    responsibleMemberId: [null as number | null],
    externalLocation: [''],
    budgetLineId: [null as number | null],
    description: [''],
    recurrence: ['NONE' as RecurrencePattern],
    recurrenceCount: [4],
    reason: [''],
    acknowledgeWarnings: [false],
    conflictNote: [''],
  });

  constructor() {
    effect(() => {
      const isOpen = this.open();
      if (!isOpen) {
        return;
      }
      const mode = this.mode();
      const ev = this.event();
      const fallbackDate = this.initialDateIso() ?? `${this.year()}-01-15`;
      const defaultDirectiveId = this.initialDirectiveId() ?? this.directives()[0]?.id ?? 0;

      untracked(() => {
        this.error.set(null);
        this.conflictCheckResult.set(null);
        this.serverWarnings.set([]);

        if ((mode === 'edit' || mode === 'move') && ev) {
          const safeStatus: Exclude<ScheduleEventStatus, 'CANCELLED'> =
            ev.status === 'CANCELLED' ? 'CONFIRMED' : ev.status;
          const spanDays = Math.max(0, dayIndexOfIso(ev.endsOn) - dayIndexOfIso(ev.startsOn));
          const targetStart = this.initialDateIso() ?? ev.startsOn;
          const targetEnd =
            mode === 'move' && this.initialDateIso()
              ? addDaysIso(targetStart, spanDays)
              : ev.endsOn;
          this.form.reset({
            directiveId: ev.directiveId,
            title: ev.title,
            category: ev.category,
            scope: ev.scope,
            status: safeStatus,
            startsOn: targetStart,
            endsOn: targetEnd,
            isAllDay: ev.isAllDay,
            startTime: minuteToTimeString(ev.startMinute, '19:00'),
            endTime: minuteToTimeString(ev.endMinute, '21:00'),
            spaceId: ev.spaceId,
            responsibleMemberId: ev.responsibleMemberId,
            externalLocation: ev.externalLocation ?? '',
            budgetLineId: ev.budgetLineId,
            description: ev.description ?? '',
            recurrence: 'NONE',
            recurrenceCount: 1,
            reason: '',
            acknowledgeWarnings: ev.warningsAcknowledged,
            conflictNote: ev.conflictNote ?? '',
          });
        } else {
          const startMin = this.initialStartMinute();
          const endMin = this.initialEndMinute();
          const isAllDay = false;
          this.form.reset({
            directiveId: defaultDirectiveId,
            title: '',
            category: 'SPECIAL_SERVICE',
            scope: 'CONGREGATION_WIDE',
            status: 'CONFIRMED',
            startsOn: fallbackDate,
            endsOn: fallbackDate,
            isAllDay,
            startTime: minuteToTimeString(startMin, '19:00'),
            endTime: minuteToTimeString(endMin, '21:00'),
            spaceId: this.spaces()[0]?.id ?? null,
            responsibleMemberId: null,
            externalLocation: '',
            budgetLineId: null,
            description: '',
            recurrence: 'NONE',
            recurrenceCount: 4,
            reason: '',
            acknowledgeWarnings: false,
            conflictNote: '',
          });
        }

        if (mode === 'move') {
          this.form.controls.reason.setValidators([Validators.required, Validators.minLength(3), Validators.maxLength(255)]);
        } else {
          this.form.controls.reason.clearValidators();
        }
        this.form.controls.reason.updateValueAndValidity();
        void this.runConflictCheck();
      });
    });
  }

  protected syncEndDateAndCheck(): void {
    const startsOn = this.form.controls.startsOn.value;
    const endsOn = this.form.controls.endsOn.value;
    if (startsOn && (!endsOn || endsOn < startsOn)) {
      this.form.controls.endsOn.setValue(startsOn);
    }
    void this.runConflictCheck();
  }

  protected applySuggestedDate(startsOn: string, endsOn: string): void {
    this.form.patchValue({ startsOn, endsOn });
    this.serverWarnings.set([]);
    void this.runConflictCheck();
  }

  protected async runConflictCheck(): Promise<void> {
    const raw = this.form.getRawValue();
    if (!raw.directiveId || !raw.startsOn || !raw.endsOn || raw.endsOn < raw.startsOn) {
      return;
    }

    const startMinute = raw.isAllDay ? null : timeStringToMinute(raw.startTime, 19 * 60);
    const endMinute = raw.isAllDay ? null : timeStringToMinute(raw.endTime, 21 * 60);
    if (!raw.isAllDay && startMinute !== null && endMinute !== null && endMinute <= startMinute) {
      return;
    }

    this.checking.set(true);
    try {
      const result = await firstValueFrom(
        this.repository.checkConflicts({
          year: this.year(),
          excludeEventId: this.mode() === 'create' ? null : (this.event()?.id ?? null),
          directiveId: Number(raw.directiveId),
          title: raw.title.trim() || 'Actividad en revisión',
          scope: raw.scope,
          startsOn: raw.startsOn,
          endsOn: raw.endsOn,
          isAllDay: raw.isAllDay,
          startMinute,
          endMinute,
          spaceId: raw.spaceId,
          responsibleMemberId: raw.responsibleMemberId,
          recurrence: this.mode() === 'create' ? raw.recurrence : 'NONE',
          recurrenceCount: this.mode() === 'create' && raw.recurrence !== 'NONE' ? Number(raw.recurrenceCount) : 1,
        }),
      );
      this.conflictCheckResult.set(result);
      this.serverWarnings.set([]);
    } catch {
      // Do not disturb the user while typing if optional preview fails; final submit checks again server-side.
    } finally {
      this.checking.set(false);
    }
  }

  protected async submit(): Promise<void> {
    const mode = this.mode();
    if (mode !== 'move' && (this.form.controls.directiveId.value < 1 || this.form.controls.title.invalid)) {
      this.form.markAllAsTouched();
      return;
    }
    if (mode === 'move' && this.form.controls.reason.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    if (raw.endsOn < raw.startsOn) {
      this.error.set('La fecha de finalización no puede ser anterior a la de inicio.');
      return;
    }

    const startMinute = raw.isAllDay ? null : timeStringToMinute(raw.startTime, 19 * 60);
    const endMinute = raw.isAllDay ? null : timeStringToMinute(raw.endTime, 21 * 60);
    if (!raw.isAllDay && startMinute !== null && endMinute !== null && endMinute <= startMinute) {
      this.error.set('La hora de finalización debe ser posterior a la hora de inicio.');
      return;
    }

    this.pending.set(true);
    this.error.set(null);

    try {
      if (mode === 'move' && this.event()) {
        const moved = await firstValueFrom(
          this.repository.moveEvent(this.event()!.id, {
            startsOn: raw.startsOn,
            endsOn: raw.endsOn,
            isAllDay: raw.isAllDay,
            startMinute,
            endMinute,
            spaceId: raw.spaceId,
            reason: raw.reason.trim(),
            acknowledgeWarnings: raw.acknowledgeWarnings,
            conflictNote: nullableText(raw.conflictNote),
          }),
        );
        this.saved.emit([moved]);
        this.open.set(false);
        return;
      }

      const payload = {
        year: this.year(),
        directiveId: Number(raw.directiveId),
        title: raw.title.trim(),
        description: nullableText(raw.description),
        category: raw.category,
        scope: raw.scope,
        startsOn: raw.startsOn,
        endsOn: raw.endsOn,
        isAllDay: raw.isAllDay,
        startMinute,
        endMinute,
        spaceId: raw.spaceId,
        externalLocation: nullableText(raw.externalLocation),
        responsibleMemberId: raw.responsibleMemberId,
        budgetLineId: raw.budgetLineId,
        status: raw.status,
        recurrence: mode === 'create' ? raw.recurrence : ('NONE' as RecurrencePattern),
        recurrenceCount: mode === 'create' && raw.recurrence !== 'NONE' ? Number(raw.recurrenceCount) : 1,
        acknowledgeWarnings: raw.acknowledgeWarnings,
        conflictNote: nullableText(raw.conflictNote),
      };

      if (mode === 'edit' && this.event()) {
        const updated = await firstValueFrom(this.repository.updateEvent(this.event()!.id, payload));
        this.saved.emit([updated]);
      } else {
        const created = await firstValueFrom(this.repository.createEvent(payload));
        this.saved.emit(created);
      }
      this.open.set(false);
    } catch (err) {
      const warnings = extractConflictWarnings(err);
      if (err instanceof DomainError && err.code === 'WARNING_CONFIRMATION_REQUIRED') {
        this.serverWarnings.set(warnings);
      }
      this.error.set(userMessage(err));
    } finally {
      this.pending.set(false);
    }
  }
}
