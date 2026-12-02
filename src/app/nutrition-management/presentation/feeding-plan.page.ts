import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { describeApiError } from '../../core/http/api-error';
import { formatDate, formatInZone, shortId } from '../../shared/care/care.utils';
import { ConfirmDialogComponent } from '../../shared/care/confirm-dialog.component';
import { PatientContextService } from '../../shared/care/patient-context.service';
import { StatusChipComponent } from '../../shared/care/status-chip.component';
import { speciesEmoji, speciesLabel } from '../../shared/species';
import { FeedingPlan } from '../domain/nutrition.models';
import { NutritionApiService } from '../infrastructure/nutrition-api.service';

/** Shows a feeding plan: the pet's active plan (mode "active") or any plan by id (mode "byId"). */
@Component({
  selector: 'app-feeding-plan-page',
  standalone: true,
  imports: [RouterLink, MatButtonModule, MatIconModule, MatProgressBarModule, TranslateModule, StatusChipComponent],
  styles: [`
    :host { display: block; }
    .fp { display: grid; gap: 18px; }
    .fp h1, .fp h2, .fp h3 { font-family: 'Nunito', 'Inter', sans-serif; color: #12304a; margin: 0; }
    .fp mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .fp-back { color: #334155; font-size: 13px; font-weight: 600; text-decoration: none; }
    .fp-card { background: #fff; border-radius: 22px; padding: 22px 24px; box-shadow: 0 6px 24px rgba(15, 23, 42, .04); }
    .fp-head { display: flex; align-items: center; gap: 20px; flex-wrap: wrap; background: linear-gradient(100deg, #fff 60%, #e2fbf5); }
    .fp-avatar { width: 84px; height: 84px; display: grid; place-items: center; border-radius: 50%; background: #d8f8f0; font-size: 42px; border: 3px solid #fff; box-shadow: 0 0 0 2px #bfeee3; }
    .fp-head-text { flex: 1; min-width: 200px; }
    .fp-head h1 { font-size: 28px; font-weight: 800; }
    .fp-head p { margin: 4px 0 0; color: #475569; font-size: 14px; }
    .fp-actions { display: flex; gap: 10px; flex-wrap: wrap; }
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 12px 18px; border: 0; border-radius: 12px; font: 700 13px 'Inter', sans-serif; text-decoration: none; cursor: pointer; white-space: nowrap; }
    .btn.teal { background: #14b8a6; color: #fff; box-shadow: 0 8px 18px #14b8a52e; }
    .btn.soft { background: #dfe8fc; color: #12304a; }
    .btn.danger { background: #fde4e4; color: #b42318; }
    .btn:disabled { opacity: .6; cursor: not-allowed; }
    .fp-tabs { display: flex; gap: 6px; padding: 8px; background: #fff; border-radius: 20px; box-shadow: 0 6px 24px rgba(15, 23, 42, .04); overflow-x: auto; }
    .fp-tabs a { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 12px 16px; border-radius: 14px; color: #334155; font: 600 14px 'Inter', sans-serif; text-decoration: none; white-space: nowrap; }
    .fp-tabs a.on { background: #14b8a6; color: #fff; box-shadow: 0 8px 16px #14b8a62e; }
    .title { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
    .title > div { flex: 1; }
    .title h2 { font-size: 18px; font-weight: 700; }
    .title small { display: block; margin-top: 2px; color: #64748b; font-size: 12px; }
    .ic { width: 38px; height: 38px; display: grid; place-items: center; border-radius: 12px; background: #d3f5ee; color: #0f766e; flex: 0 0 38px; }
    .ic.blue { background: #dfe8fc; color: #1d4ed8; }
    .ic.orange { background: #fdebd0; color: #b45309; }
    .chip { display: inline-flex; align-items: center; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; background: #c9f6ec; color: #0f766e; }
    .chip.blue { background: #dbe7fb; color: #1d4ed8; }
    .facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin: 0; }
    .facts dt { font-size: 12px; color: #64748b; }
    .facts dd { margin: 4px 0 0; font-weight: 700; color: #12304a; }
    .slot { padding: 14px 16px; margin-top: 10px; border-radius: 14px; background: #eef3fd; }
    .slot-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .slot-top strong { display: inline-flex; align-items: center; gap: 8px; color: #12304a; font-size: 15px; }
    .slot-time { padding: 3px 10px; border-radius: 8px; background: #fff; color: #1d4ed8; font: 700 12px monospace; }
    .slot p { margin: 8px 0 0; color: #475569; font-size: 13px; }
    .slot p b { color: #12304a; }
    .note { padding: 14px 16px; border-radius: 14px; background: #eef3fd; color: #334155; font-size: 14px; line-height: 1.6; white-space: pre-line; }
    .rev { display: block; padding: 14px 16px; margin-top: 10px; border-radius: 14px; background: #eef3fd; }
    .rev summary { cursor: pointer; font-weight: 700; color: #12304a; }
    .muted { color: #64748b; font-size: 13px; }
    .empty { text-align: center; padding: 28px 0; color: #64748b; }
    .empty mat-icon { font-size: 34px !important; width: 34px !important; height: 34px !important; color: #14b8a6; }
    @media (max-width: 700px) { .facts { grid-template-columns: 1fr; } }
  `],
  template: `
    <div class="fp">
      <a class="fp-back" routerLink="/patients">← Volver a Pacientes</a>

      <header class="fp-card fp-head">
        <div class="fp-avatar" aria-hidden="true">{{ emoji(patient()?.species) }}</div>
        <div class="fp-head-text">
          <h1>{{ petName() }}</h1>
          <p>{{ patient()?.species ? label(patient()?.species) : 'Plan alimentario' }}</p>
        </div>
        <div class="fp-actions">
          <a class="btn soft" [routerLink]="['/patients', petId(), 'schedule']" [queryParams]="tabQuery()"><mat-icon>event_available</mat-icon>Agendar Cita</a>
          @if (petId()) {
            <a class="btn teal" [routerLink]="['/patients', petId(), 'attention']" [queryParams]="{ clinicId: clinicId(), name: petName() }"><mat-icon>add_circle_outline</mat-icon>Registrar atención</a>
          }
        </div>
      </header>

      <nav class="fp-tabs" aria-label="Secciones del paciente">
        <a [routerLink]="['/patients', petId()]" [queryParams]="tabQuery()"><mat-icon>grid_view</mat-icon>Resumen</a>
        <a [routerLink]="['/patients', petId()]" [queryParams]="tabQuery('history')"><mat-icon>assignment</mat-icon>Historial clínico</a>
        <a [routerLink]="['/patients', petId()]" [queryParams]="tabQuery('evolution')"><mat-icon>trending_up</mat-icon>Evolución</a>
 <a [routerLink]="['/medication/patients', petId()]" [queryParams]="{ clinicId: clinicId() }"><mat-icon>medication</mat-icon>Medicación</a>
        <a class="on" [routerLink]="['/nutrition/patients', petId()]" [queryParams]="{ clinicId: clinicId() }"><mat-icon>restaurant</mat-icon>Plan alimentario</a>
      </nav>

      @if (loading()) { <mat-progress-bar mode="indeterminate" /> }
      @if (error()) { <div class="care-error" role="alert"><mat-icon>error_outline</mat-icon><span>{{ error() }}</span></div> }

      @if (noActive()) {
        <div class="fp-card empty"><mat-icon>restaurant</mat-icon><p>{{ 'nutrition.plan.no-active' | translate }}</p>
          @if (petId()) {
            <a class="btn teal" [routerLink]="['/nutrition/patients', petId(), 'new']" [queryParams]="{ clinicId: clinicId() }"><mat-icon>add</mat-icon>{{ 'nutrition.plan.new' | translate }}</a>
          }
        </div>
      }

      @if (plan(); as p) {
        @if (!p.active) {
          <div class="fp-card" style="background:#fff7ed"><strong>{{ 'nutrition.plan.inactive-banner' | translate }}</strong></div>
        }

        <section class="fp-card">
          <header class="title">
            <span class="ic"><mat-icon>restaurant</mat-icon></span>
            <div><h2>Plan actual</h2><small>{{ p.foodName }}</small></div>
            <app-status-chip [status]="p.active ? 'active' : 'inactive'" prefix="nutrition.status" />
          </header>
          <dl class="facts">
            <div><dt>Alimento</dt><dd>{{ p.foodName }}</dd></div>
            <div><dt>Frecuencia general</dt><dd>{{ p.schedules.length }} toma(s) diaria(s)</dd></div>
            <div><dt>{{ 'nutrition.fields.period' | translate }}</dt><dd>{{ fmt(p.startDate) }} → {{ p.endDate ? fmt(p.endDate) : ('care.common.open-ended' | translate) }}</dd></div>
            <div><dt>{{ 'care.fields.timezone' | translate }}</dt><dd>{{ p.timeZoneId }}</dd></div>
            @if (p.revision) { <div><dt>{{ 'nutrition.fields.revision' | translate }}</dt><dd>#{{ p.revision }}</dd></div> }
            <div><dt>{{ 'nutrition.fields.reminders' | translate }}</dt><dd>{{ (p.remindersEnabled ? 'care.common.on' : 'care.common.off') | translate }}</dd></div>
          </dl>
          @if (p.active) {
            <div class="fp-actions" style="margin-top:18px">
              <a class="btn soft" [routerLink]="['/nutrition/plans', p.planId, 'edit']" [queryParams]="{ petId: petId(), clinicId: clinicId() }"><mat-icon>edit</mat-icon>{{ 'nutrition.plan.edit' | translate }}</a>
              <button class="btn danger" type="button" [disabled]="busy()" (click)="confirmDeactivate()"><mat-icon>pause_circle</mat-icon>{{ 'nutrition.plan.deactivate' | translate }}</button>
            </div>
          } @else if (petId()) {
            <div class="fp-actions" style="margin-top:18px">
              <a class="btn teal" [routerLink]="['/nutrition/patients', petId(), 'new']" [queryParams]="{ clinicId: clinicId() }"><mat-icon>add</mat-icon>{{ 'nutrition.plan.new' | translate }}</a>
            </div>
          }
        </section>

        <section class="fp-card">
          <header class="title">
            <span class="ic blue"><mat-icon>schedule</mat-icon></span>
            <div><h2>Horarios de alimentación</h2><small>Distribución diaria de las tomas y pautas asociadas</small></div>
            <span class="chip blue">{{ p.schedules.length }} tomas / día</span>
          </header>
          @for (s of p.schedules; track $index) {
            <div class="slot">
              <div class="slot-top">
                <strong><mat-icon>{{ slotIcon(s.localTime) }}</mat-icon>{{ slotLabel(s.localTime) }} (Toma {{ $index + 1 }})</strong>
                <span class="slot-time">{{ s.localTime }} hrs</span>
              </div>
              <p><b>Ración:</b> {{ s.quantity }} {{ s.unit }}</p>
              <p>
                @for (d of s.daysOfWeek; track d; let last = $last) { {{ 'care.days.' + d | translate }}{{ last ? '' : ', ' }} }
              </p>
            </div>
          } @empty { <p class="muted">{{ 'nutrition.plan.no-schedules' | translate }}</p> }
        </section>

        <section class="fp-card">
          <header class="title">
            <span class="ic orange"><mat-icon>rule</mat-icon></span>
            <div><h2>{{ 'nutrition.fields.recommendations' | translate }}</h2><small>Pautas veterinarias y restricciones esenciales</small></div>
          </header>
          @for (line of recLines(p.recommendations); track $index) {
            <div class="note" [style.margin-top.px]="$index ? 10 : 0">{{ line }}</div>
          } @empty {
            <div class="note">—</div>
          }
        </section>

        @if (p.revisions.length > 0) {
          <section class="fp-card">
            <header class="title">
              <span class="ic"><mat-icon>history</mat-icon></span>
              <div><h2>{{ 'nutrition.plan.history' | translate }}</h2><small>{{ 'nutrition.plan.history-hint' | translate }}</small></div>
            </header>
            @for (r of p.revisions; track $index) {
              <details class="rev">
                <summary>
                  {{ 'nutrition.fields.revision' | translate }} {{ r.revision ? '#' + r.revision : '' }} · {{ r.foodName }}
                  @if (r.createdAt) { <span class="muted"> · {{ 'nutrition.plan.replaced-at' | translate }} {{ fmtZone(r.createdAt, p.timeZoneId) }}</span> }
                </summary>
                <p class="muted" style="margin:8px 0 4px">{{ fmt(r.startDate) }} → {{ r.endDate ? fmt(r.endDate) : ('care.common.open-ended' | translate) }}</p>
                @for (s of r.schedules; track $index) { <div>{{ s.localTime }} — {{ s.quantity }} {{ s.unit }}</div> }
                @if (r.recommendations) { <p style="white-space:pre-line;margin:8px 0 0">{{ r.recommendations }}</p> }
              </details>
            }
          </section>
        }
      }
    </div>
  `,
})
export class FeedingPlanPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(NutritionApiService);
  private readonly context = inject(PatientContextService);
  private readonly dialog = inject(MatDialog);
  private readonly snack = inject(MatSnackBar);
  private readonly translate = inject(TranslateService);

  private readonly mode = (this.route.snapshot.data['mode'] as 'active' | 'byId') ?? 'active';
  protected readonly petId = signal(this.route.snapshot.paramMap.get('petId') ?? this.route.snapshot.queryParamMap.get('petId') ?? '');
  protected readonly clinicId = signal(this.route.snapshot.queryParamMap.get('clinicId') ?? this.context.clinicId() ?? '');
  protected readonly plan = signal<FeedingPlan | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly noActive = signal(false);
  protected readonly error = signal('');

  protected readonly patient = () => this.context.patient(this.petId());
  protected readonly petName = () => this.patient()?.name || shortId(this.petId());
  protected readonly emoji = speciesEmoji;
  protected readonly label = (s: string | undefined) => speciesLabel(s ?? '');
  protected fmt = (d: string) => formatDate(d);
  protected fmtZone = (iso: string, tz: string) => formatInZone(iso, tz);

  protected tabQuery(tab?: string): Record<string, string> {
    const p = this.patient();
    const q: Record<string, string> = { clinicId: this.clinicId(), name: p?.name ?? '', species: p?.species ?? '' };
    if (tab) q['tab'] = tab;
    return q;
  }

  protected recLines(text: string | null | undefined): string[] {
    return (text ?? '').split(/\r?\n+/).map((l) => l.trim()).filter(Boolean);
  }

  protected slotIcon(time: string): string {
    const h = Number(time.slice(0, 2));
    return h < 12 ? 'wb_sunny' : h < 19 ? 'light_mode' : 'nights_stay';
  }

  protected slotLabel(time: string): string {
    const h = Number(time.slice(0, 2));
    return h < 12 ? 'Mañana' : h < 19 ? 'Tarde / Mediodía' : 'Noche';
  }

  ngOnInit(): void {
    this.load();
  }

  protected confirmDeactivate(): void {
    this.dialog
      .open(ConfirmDialogComponent, {
        data: { titleKey: 'nutrition.confirm.deactivate-title', messageKey: 'nutrition.confirm.deactivate-message', confirmKey: 'nutrition.confirm.deactivate-action', destructive: true },
      })
      .afterClosed()
      .subscribe((ok) => ok && this.deactivate());
  }

  private deactivate(): void {
    const plan = this.plan();
    if (!plan) return;
    this.busy.set(true);
    this.api.deactivate(plan.planId).subscribe({
      next: () => {
        this.busy.set(false);
        this.snack.open(this.translate.instant('nutrition.plan.deactivated'), undefined, { duration: 4000, panelClass: 'success-snackbar' });
        if (this.mode === 'active') {
          // GET /active now answers 404 by design; the plan stays readable by id.
          this.plan.set(null);
          this.noActive.set(true);
        } else {
          this.load();
        }
      },
      error: (e) => {
        this.busy.set(false);
        this.showError(e);
      },
    });
  }

  private load(): void {
    this.loading.set(true);
    this.error.set('');
    this.noActive.set(false);
    const request = this.mode === 'active' ? this.api.active(this.petId()) : this.api.get(this.route.snapshot.paramMap.get('planId') ?? '');
    request.subscribe({
      next: (plan) => {
        this.plan.set(plan);
        if (!this.petId() && plan.petId) this.petId.set(plan.petId);
        if (!this.clinicId() && plan.clinicId) this.clinicId.set(plan.clinicId);
        this.loading.set(false);
      },
      error: (e) => {
        this.loading.set(false);
        if (this.mode === 'active' && describeApiError(e).status === 404) this.noActive.set(true);
        else this.showError(e);
      },
    });
  }

  private showError(e: unknown): void {
    const info = describeApiError(e);
    const text = this.translate.instant(info.key) as string;
    this.error.set(info.detail ? `${text} ${info.detail}` : text);
  }
}