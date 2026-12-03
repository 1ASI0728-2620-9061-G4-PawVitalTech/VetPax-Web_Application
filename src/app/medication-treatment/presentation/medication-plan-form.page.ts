import { Component, OnInit, inject, signal } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { describeApiError } from '../../core/http/api-error';
import { shortId, toApiTime, toDateOnly } from '../../shared/care/care.utils';
import { PatientContextService } from '../../shared/care/patient-context.service';
import { PatientHeaderComponent } from '../../shared/care/patient-header.component';
import { ScheduleEditorComponent, buildScheduleArray } from '../../shared/care/schedule-editor.component';
import { PrescribeMedicationRequest } from '../domain/medication.models';
import { MAX_DAILY_SCHEDULES, MAX_TREATMENT_DAYS, MED_ROUTES, doseMessage, unitsForRoute } from '../domain/medication-rules';
import { ClinicalService } from '../../pet-clinical-care/clinical.service';
import { ClinicalRecordAttention } from '../../pet-clinical-care/clinical.models';
import { catchError, of } from 'rxjs';
import { MedicationApiService } from '../infrastructure/medication-api.service';

const GUID = /^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/;

function endNotBeforeStart(group: AbstractControl): ValidationErrors | null {
  const start = group.get('startDate')?.value as Date | null;
  const end = group.get('endDate')?.value as Date | null;
  if (start && end && end < start) return { range: true };
  if (start && end && (end.getTime() - start.getTime()) / 86400000 > MAX_TREATMENT_DAYS) return { long: true };
  return null;
}

@Component({
  selector: 'app-medication-plan-form-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatSelectModule, MatDatepickerModule, MatButtonModule, MatIconModule, TranslateModule, ScheduleEditorComponent, PatientHeaderComponent],
  styles: [`
    :host { display: block; }
    .mf { display: grid; gap: 18px; }
    .title h2 { margin: 0; font: 800 24px 'Nunito', 'Inter', sans-serif; color: #12304a; }
    .title p { margin: 4px 0 0; color: #64748b; font-size: 14px; }
    .card { background: #fff; border-radius: 22px; padding: 22px 24px; box-shadow: 0 6px 24px rgba(15, 23, 42, .04); }
    .card-head { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; }
    .card-head > div { flex: 1; }
    .card-head h3 { margin: 0; font: 800 18px 'Nunito', 'Inter', sans-serif; color: #12304a; }
    .card-head small { display: block; margin-top: 2px; color: #64748b; font-size: 12.5px; }
    .ic { width: 40px; height: 40px; display: grid; place-items: center; border-radius: 13px; background: #d3f5ee; color: #0f766e; flex: 0 0 40px; }
    .ic.blue { background: #dfe8fc; color: #1d4ed8; }
    .tz { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; background: #e4edfd; color: #1d4ed8; font: 700 12px 'Inter', sans-serif; white-space: nowrap; }
    .tz mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 16px; }
    .c3 { grid-column: span 3; } .c2 { grid-column: span 2; } .c6 { grid-column: span 6; }
    mat-form-field { width: 100%; }
    .actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 14px 24px; border: 0; border-radius: 14px; font: 800 14px 'Inter', sans-serif; text-decoration: none; cursor: pointer; }
    .btn.teal { background: #14b8a6; color: #fff; box-shadow: 0 10px 20px #14b8a52e; }
    .btn.teal:disabled { opacity: .6; cursor: not-allowed; }
    .btn.soft { background: #dfe8fc; color: #12304a; }
    .btn mat-icon { font-size: 20px; width: 20px; height: 20px; }
    .err { color: #b42318; font-size: 13px; font-weight: 600; margin: 4px 0 0; }
    @media (max-width: 800px) { .c3, .c2 { grid-column: span 6; } .card { padding: 18px 16px; } }
  `],
  template: `
    <div class="mf">
      <app-patient-header [petId]="petId" [clinicId]="clinicId" active="medication" />

      <div class="title">
        <h2>Nueva prescripción</h2>
        <p>Registra el tratamiento de {{ petName }}. Los datos se guardan en su plan de medicación.</p>
      </div>

      @if (!clinicId) {
        <div class="care-error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ 'care.errors.no-clinic' | translate }}</span></div>
      }
      @if (error()) { <div class="care-error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></div> }

      <form [formGroup]="form" (ngSubmit)="submit()" class="mf">
        <section class="card">
          <header class="card-head">
            <span class="ic"><mat-icon>medication</mat-icon></span>
            <div><h3>Medicamento y vigencia</h3><small>Qué se receta, por qué vía y durante cuánto tiempo</small></div>
            <span class="tz"><mat-icon>schedule</mat-icon>Hora de Perú (America/Lima)</span>
          </header>
          <div class="grid">
            <mat-form-field appearance="outline" class="c3" subscriptSizing="dynamic">
              <mat-label>Medicamento</mat-label>
              <input matInput formControlName="medicationName" maxlength="200" autocomplete="off" />
              @if (form.controls.medicationName.errors?.['required']) { <mat-error>{{ 'care.errors.required' | translate }}</mat-error> }
              @else if (form.controls.medicationName.errors?.['minlength']) { <mat-error>Escribe al menos 2 caracteres.</mat-error> }
            </mat-form-field>
            <mat-form-field appearance="outline" class="c3" subscriptSizing="dynamic">
              <mat-label>Vía de administración</mat-label>
              <mat-select formControlName="route">
                @for (r of routes; track r.value) { <mat-option [value]="r.value">{{ r.value }}</mat-option> }
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline" class="c6" subscriptSizing="dynamic">
              <mat-label>Indicaciones</mat-label>
              <textarea matInput rows="3" formControlName="instructions" maxlength="2000" placeholder="Ej. Administrar con alimento. No suspender sin indicación del veterinario."></textarea>
            </mat-form-field>
            <mat-form-field appearance="outline" class="c2" subscriptSizing="dynamic">
              <mat-label>Fecha de inicio</mat-label>
              <input matInput [matDatepicker]="startPicker" formControlName="startDate" [min]="today" />
              <mat-datepicker-toggle matIconSuffix [for]="startPicker" />
              <mat-datepicker #startPicker />
              @if (form.controls.startDate.errors?.['required']) { <mat-error>{{ 'care.errors.required' | translate }}</mat-error> }
            </mat-form-field>
            <mat-form-field appearance="outline" class="c2" subscriptSizing="dynamic">
              <mat-label>Fecha de fin (opcional)</mat-label>
              <input matInput [matDatepicker]="endPicker" formControlName="endDate" [min]="form.controls.startDate.value ?? today" [max]="endLimit" />
              <mat-datepicker-toggle matIconSuffix [for]="endPicker" />
              <mat-datepicker #endPicker />
            </mat-form-field>
            <mat-form-field appearance="outline" class="c2" subscriptSizing="dynamic">
              <mat-label>Atención asociada (opcional)</mat-label>
              <mat-select formControlName="clinicalAttentionId">
                <mat-option value="">Sin atención asociada</mat-option>
                @for (a of attentions(); track a.attentionId) { <mat-option [value]="a.attentionId">{{ attentionLabel(a) }}</mat-option> }
              </mat-select>
            </mat-form-field>
          </div>
          @if (form.errors?.['range']) { <p class="err">La fecha de fin no puede ser anterior a la de inicio.</p> }
          @if (form.errors?.['long']) { <p class="err">El tratamiento no puede durar más de {{ maxDays }} días. Si necesitas más, deja la fecha de fin vacía.</p> }
        </section>

        <section class="card">
          <header class="card-head">
            <span class="ic blue"><mat-icon>alarm</mat-icon></span>
            <div><h3>Horarios y dosis</h3><small>Cada fila genera una toma en los días y la hora indicados (máximo {{ maxRows }} por día)</small></div>
          </header>
          <app-schedule-editor [schedules]="form.controls.schedules" quantityLabel="medication.fields.amount" [units]="units()" [doseCheck]="doseCheck" [maxRows]="maxRows" />
        </section>

        <div class="actions">
          <button class="btn teal" type="submit" [disabled]="saving() || !clinicId"><mat-icon>check</mat-icon>Prescribir</button>
          <a class="btn soft" [routerLink]="['/medication/patients', petId]" [queryParams]="{ clinicId: clinicId }">Cancelar</a>
        </div>
      </form>
    </div>
  `,
})
export class MedicationPlanFormPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(MedicationApiService);
  private readonly context = inject(PatientContextService);
  private readonly snack = inject(MatSnackBar);
  private readonly translate = inject(TranslateService);
  private readonly clinical = inject(ClinicalService);

  protected readonly routes = MED_ROUTES;
  protected readonly maxRows = MAX_DAILY_SCHEDULES;
  protected readonly maxDays = MAX_TREATMENT_DAYS;
  protected readonly attentions = signal<ClinicalRecordAttention[]>([]);
  protected readonly units = signal<string[]>(unitsForRoute('Oral'));
  protected readonly doseCheck = (unit: string, amount: number | null): string => doseMessage(unit, amount);

  protected get endLimit(): Date | null {
    const start = this.form.controls.startDate.value;
    return start ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + MAX_TREATMENT_DAYS) : null;
  }

  protected attentionLabel(a: ClinicalRecordAttention): string {
    const date = new Date(a.attentionDate).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
    return `${date} · ${a.reason}`;
  }

  ngOnInit(): void {
    this.form.controls.route.valueChanges.subscribe((route) => {
      const allowed = unitsForRoute(route);
      this.units.set(allowed);
      for (const s of this.form.controls.schedules.controls) {
        if (!allowed.includes(s.controls.unit.value)) s.controls.unit.setValue(allowed[0]);
      }
    });
    this.form.controls.schedules.controls.forEach((s) => s.controls.unit.setValue(this.units()[0]));
    if (this.clinicId) {
      this.clinical.clinicalRecords(this.petId, this.clinicId).pipe(catchError(() => of(null))).subscribe((h) => {
        this.attentions.set([...(h?.attentions ?? [])].sort((a, b) => b.attentionDate.localeCompare(a.attentionDate)).slice(0, 15));
      });
    }
  }

  private scheduleProblem(): string {
    const rows = this.form.controls.schedules.getRawValue();
    for (const r of rows) {
      const msg = doseMessage(r.unit, r.quantity);
      if (msg) return msg;
    }
    for (let i = 0; i < rows.length; i++) {
      for (let j = i + 1; j < rows.length; j++) {
        if (rows[i].localTime === rows[j].localTime && rows[i].daysOfWeek.some((d) => rows[j].daysOfWeek.includes(d))) {
          return `Hay dos horarios a las ${rows[i].localTime} en el mismo día. Cambia la hora o los días de uno de ellos.`;
        }
      }
    }
    return '';
  }

  protected readonly petId = this.route.snapshot.paramMap.get('petId') ?? '';
  protected readonly clinicId = this.route.snapshot.queryParamMap.get('clinicId') ?? this.context.clinicId() ?? '';
  protected readonly petName = this.context.patient(this.petId)?.name || shortId(this.petId);
  protected readonly today = new Date(new Date().setHours(0, 0, 0, 0));
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  protected readonly form = new FormGroup(
    {
      medicationName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2), Validators.maxLength(200)] }),
      route: new FormControl('Oral', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
      instructions: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(2000)] }),
      startDate: new FormControl<Date | null>(null, Validators.required),
      endDate: new FormControl<Date | null>(null),
      timeZoneId: new FormControl('America/Lima', { nonNullable: true }), // fijo: hora de Perú
      clinicalAttentionId: new FormControl('', { nonNullable: true, validators: [Validators.pattern(GUID)] }),
      schedules: buildScheduleArray(),
    },
    { validators: [endNotBeforeStart] },
  );

  protected submit(): void {
    this.error.set('');
    if (this.form.invalid || !this.clinicId) {
      this.form.markAllAsTouched();
      return;
    }
    const problem = this.scheduleProblem();
    if (problem) {
      this.error.set(problem);
      return;
    }
    const v = this.form.getRawValue();
    const request: PrescribeMedicationRequest = {
      clinicId: this.clinicId,
      clinicalAttentionId: v.clinicalAttentionId.trim() || undefined,
      medicationName: v.medicationName.trim(),
      route: v.route.trim(),
      instructions: v.instructions.trim() || undefined,
      startDate: toDateOnly(v.startDate as Date),
      endDate: v.endDate ? toDateOnly(v.endDate) : undefined,
      timeZoneId: v.timeZoneId,
      schedules: v.schedules.map((s) => ({
        localTime: toApiTime(s.localTime),
        daysOfWeek: s.daysOfWeek,
        amount: Number(s.quantity),
        unit: s.unit.trim(),
      })),
    };

    this.saving.set(true);
    this.api.prescribe(this.petId, request).subscribe({
      next: () => {
        this.snack.open(this.translate.instant('medication.form.saved'), undefined, { duration: 4000, panelClass: 'success-snackbar' });
        void this.router.navigate(['/medication/patients', this.petId], { queryParams: { clinicId: this.clinicId } });
      },
      error: (e) => {
        const info = describeApiError(e);
        const text = this.translate.instant(info.key) as string;
        this.error.set(info.detail ? `${text} ${info.detail}` : text);
        this.saving.set(false);
      },
    });
  }
}