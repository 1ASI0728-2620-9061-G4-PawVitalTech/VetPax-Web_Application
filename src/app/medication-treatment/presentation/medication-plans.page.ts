import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { describeApiError } from '../../core/http/api-error';
import { formatDate, shortId } from '../../shared/care/care.utils';
import { PatientContextService } from '../../shared/care/patient-context.service';
import { PatientHeaderComponent } from '../../shared/care/patient-header.component';
import { StatusChipComponent } from '../../shared/care/status-chip.component';
import { MedicationPlan } from '../domain/medication.models';
import { MedicationApiService } from '../infrastructure/medication-api.service';

@Component({
  selector: 'app-medication-plans-page',
  standalone: true,
  imports: [RouterLink, MatIconModule, MatProgressBarModule, TranslateModule, StatusChipComponent, PatientHeaderComponent],
  styles: [`
    :host { display: block; }
    .mp { display: grid; gap: 18px; }
    .bar { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
    .bar > div { flex: 1; min-width: 200px; }
    .bar h2 { margin: 0; font: 800 22px 'Nunito', 'Inter', sans-serif; color: #12304a; }
    .bar small { color: #64748b; font-size: 13px; }
    .btn { display: inline-flex; align-items: center; gap: 6px; padding: 12px 18px; border-radius: 12px; background: #14b8a6; color: #fff; font: 700 13px 'Inter', sans-serif; text-decoration: none; box-shadow: 0 8px 18px #14b8a52e; }
    .btn mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .plan { display: block; padding: 20px 24px; border-radius: 22px; background: #fff; box-shadow: 0 6px 24px rgba(15, 23, 42, .04); text-decoration: none; color: inherit; border: 2px solid transparent; transition: border-color .15s, transform .15s; }
    .plan:hover { border-color: #14b8a6; transform: translateY(-1px); }
    .plan-top { display: flex; align-items: center; gap: 12px; }
    .ic { width: 42px; height: 42px; display: grid; place-items: center; border-radius: 13px; background: #d3f5ee; color: #0f766e; flex: 0 0 42px; }
    .plan-top strong { flex: 1; font: 800 18px 'Nunito', 'Inter', sans-serif; color: #12304a; }
    .facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin: 16px 0 0; }
    .facts dt { font-size: 12px; color: #64748b; }
    .facts dd { margin: 4px 0 0; font-weight: 700; color: #12304a; }
    .empty { text-align: center; padding: 34px 16px; border-radius: 22px; background: #fff; box-shadow: 0 6px 24px rgba(15, 23, 42, .04); color: #64748b; }
    .empty mat-icon { font-size: 36px; width: 36px; height: 36px; color: #14b8a6; }
    @media (max-width: 700px) { .facts { grid-template-columns: 1fr; } }
  `],
  template: `
    <div class="mp">
      <app-patient-header [petId]="petId" [clinicId]="clinicId" active="medication" />

      <div class="bar">
        <div>
          <h2>Tratamientos de {{ petName }}</h2>
          <small>Planes de medicación prescritos al paciente</small>
        </div>
        <a class="btn" [routerLink]="['/medication/patients', petId, 'new']" [queryParams]="{ clinicId: clinicId }">
          <mat-icon>add</mat-icon>Nueva prescripción
        </a>
      </div>

      @if (loading()) { <mat-progress-bar mode="indeterminate" /> }
      @if (error()) { <div class="care-error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></div> }

      @if (!loading() && !error() && plans().length === 0) {
        <div class="empty"><mat-icon>medication</mat-icon><p>{{ 'medication.plans.empty' | translate }}</p></div>
      }

      @for (plan of plans(); track plan.planId) {
        <a class="plan" [routerLink]="['/medication/plans', plan.planId]" [queryParams]="{ petId: petId, clinicId: clinicId }">
          <div class="plan-top">
            <span class="ic"><mat-icon>medication</mat-icon></span>
            <strong>{{ plan.medicationName }}</strong>
            <app-status-chip [status]="plan.status" prefix="medication.status" />
          </div>
          <dl class="facts">
            <div><dt>{{ 'medication.fields.route' | translate }}</dt><dd>{{ plan.route || '—' }}</dd></div>
            <div><dt>{{ 'medication.fields.period' | translate }}</dt><dd>{{ fmt(plan.startDate) }} → {{ plan.endDate ? fmt(plan.endDate) : ('care.common.open-ended' | translate) }}</dd></div>
            <div><dt>{{ 'medication.fields.schedules' | translate }}</dt><dd>{{ plan.schedules.length }}</dd></div>
          </dl>
        </a>
      }
    </div>
  `,
})
export class MedicationPlansPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(MedicationApiService);
  private readonly context = inject(PatientContextService);
  private readonly translate = inject(TranslateService);

  protected readonly petId = this.route.snapshot.paramMap.get('petId') ?? '';
  protected readonly clinicId = this.route.snapshot.queryParamMap.get('clinicId') ?? this.context.clinicId() ?? '';
  protected readonly petName = this.context.patient(this.petId)?.name || shortId(this.petId);
  protected readonly plans = signal<MedicationPlan[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  protected fmt = (d: string) => formatDate(d);

  ngOnInit(): void {
    this.api.listByPet(this.petId).subscribe({
      next: (plans) => {
        this.plans.set(plans);
        this.loading.set(false);
      },
      error: (e) => {
        this.error.set(this.translate.instant(describeApiError(e).key));
        this.loading.set(false);
      },
    });
  }
}
