import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { userMessage } from '../../../core/errors/domain-error';
import { DialogComponent } from '../../../shared/ui/dialog.component';
import { IconComponent } from '../../../shared/ui/icon.component';
import { FileDownloadService } from '../../../shared/utils/file-download.service';
import { ImportItemsResult } from '../data/planning.models';
import { PlanningRepository } from '../data/planning.repository';

/** Import activities from CSV or pasted Excel/TSV text into a directive's work plan. */
@Component({
  selector: 'app-work-plan-import-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DialogComponent, FormsModule, IconComponent],
  styles: `
    @use 'tokens' as *;

    .import-box {
      padding: $space-3;
      background: $color-surface-2;
      border: 1px solid $color-border;
      border-radius: $radius-control;
      display: flex;
      flex-direction: column;
      gap: $space-2;
    }

    .import-textarea {
      font-family: $font-mono;
      font-size: $font-size-xs;
    }

    .import-errors {
      margin: 0;
      padding-left: $space-4;
      font-size: $font-size-xs;
      display: flex;
      flex-direction: column;
      gap: $space-1;
    }
  `,
  template: `
    <app-dialog [(open)]="open" [title]="'Importar actividades · ' + directiveName()" variant="wide">
      <div class="stack">
        <div class="import-box">
          <div class="cluster">
            <button type="button" class="btn btn--secondary btn--sm" (click)="downloadTemplate()">
              <app-icon name="download" [size]="15" />
              Descargar plantilla CSV
            </button>

            <label class="btn btn--soft btn--sm" for="work-plan-csv-file">
              <app-icon name="upload" [size]="15" />
              Cargar archivo (.csv / .tsv)
              <input
                id="work-plan-csv-file"
                type="file"
                accept=".csv,.tsv,.txt,text/csv"
                hidden
                (change)="onFileSelected($event)"
              />
            </label>

            @if (selectedFilename()) {
              <span class="badge badge--info">{{ selectedFilename() }}</span>
            }
          </div>

          <p class="text-small text-muted">
            Columnas esperadas: <code>titulo,categoria,alcance,fecha_inicio,fecha_fin,todo_el_dia,hora_inicio,hora_fin,espacio,presupuesto,descripcion</code>.
            También puedes pegar filas copiadas directamente desde Excel (separadas por tabulador).
          </p>
        </div>

        <div class="field">
          <label for="work-plan-csv-text">Contenido CSV o tabla pegada de Excel *</label>
          <textarea
            id="work-plan-csv-text"
            class="textarea import-textarea"
            rows="9"
            [(ngModel)]="csvText"
            placeholder="titulo;fecha_inicio;hora_inicio;hora_fin;espacio&#10;Vigilia Juvenil;2026-03-20;19:00;22:00;Templo Principal"
          ></textarea>
        </div>

        @if (result(); as res) {
          <div class="alert" [class.alert--warning]="res.errorCount > 0 || res.skippedCount > 0" [class.alert--success]="res.errorCount === 0 && res.skippedCount === 0">
            <strong>Resultado de la importación:</strong>
            {{ res.createdCount }} actividad(es) creada(s),
            {{ res.skippedCount }} omitida(s) por duplicidad,
            {{ res.errorCount }} fila(s) con error.
            @if (res.rowErrors.length > 0) {
              <ul class="import-errors">
                @for (errRow of res.rowErrors; track $index) {
                  <li>
                    Fila {{ errRow.rowNumber }}
                    @if (errRow.title) {
                      ({{ errRow.title }})
                    }
                    : {{ errRow.message }}
                  </li>
                }
              </ul>
            }
          </div>
        }

        @if (error()) {
          <div class="alert alert--danger" role="alert">{{ error() }}</div>
        }
      </div>

      <div dialog-footer>
        <button type="button" class="btn btn--secondary" (click)="open.set(false)">Cerrar</button>
        <button
          type="button"
          class="btn btn--primary"
          [disabled]="pending() || csvText.trim().length === 0"
          (click)="importNow()"
        >
          {{ pending() ? 'Importando…' : 'Importar actividades' }}
        </button>
      </div>
    </app-dialog>
  `,
})
export class WorkPlanImportDialogComponent {
  private readonly repository = inject(PlanningRepository);
  private readonly fileDownload = inject(FileDownloadService);

  readonly open = model(false);
  readonly workPlanId = input<number | null>(null);
  readonly directiveName = input('');
  readonly imported = output<ImportItemsResult>();

  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly selectedFilename = signal<string | null>(null);
  protected readonly result = signal<ImportItemsResult | null>(null);
  protected csvText = '';

  constructor() {
    effect(() => {
      if (!this.open()) {
        return;
      }
      untracked(() => {
        this.error.set(null);
        this.result.set(null);
        this.selectedFilename.set(null);
        this.csvText = '';
      });
    });
  }

  protected async downloadTemplate(): Promise<void> {
    try {
      const blob = await firstValueFrom(this.repository.downloadImportTemplateCsv());
      this.fileDownload.save(blob, 'plantilla-plan-directiva.csv');
    } catch (err) {
      this.error.set(userMessage(err));
    }
  }

  protected async onFileSelected(event: Event): Promise<void> {
    const inputEl = event.target as HTMLInputElement | null;
    const file = inputEl?.files?.[0];
    if (!file) {
      return;
    }
    try {
      this.selectedFilename.set(file.name);
      this.csvText = await file.text();
      this.error.set(null);
    } catch {
      this.error.set('No se pudo leer el archivo seleccionado.');
    }
  }

  protected async importNow(): Promise<void> {
    const planId = this.workPlanId();
    const text = this.csvText.trim();
    if (!planId || text.length === 0) {
      return;
    }

    this.pending.set(true);
    this.error.set(null);
    try {
      const res = await firstValueFrom(this.repository.importWorkPlanCsv(planId, text));
      this.result.set(res);
      this.imported.emit(res);
    } catch (err) {
      this.error.set(userMessage(err));
    } finally {
      this.pending.set(false);
    }
  }
}
