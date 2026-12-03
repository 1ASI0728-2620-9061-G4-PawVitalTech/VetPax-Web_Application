import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { speciesEmoji, speciesLabel } from '../species';
import { PatientContextService } from './patient-context.service';
import { shortId } from './care.utils';

/** Cabecera del paciente + pestañas (Resumen, Historial, Evolución, Medicación, Plan alimentario) para las pantallas de cuidado. */
@Component({
  selector: 'app-patient-header',
  standalone: true,
  imports: [RouterLink, MatIconModule],
  styles: [`
    :host { display: grid; gap: 18px; margin-bottom: 18px; }
    h1 { font-family: 'Nunito', 'Inter', sans-serif; color: #12304a; margin: 0; }
    mat-icon { font-size: 18px; width: 18px; height: 18px; }
    .back { color: #334155; font-size: 13px; font-weight: 600; text-decoration: none; }
    .card { display: flex; align-items: center; gap: 20px; flex-wrap: wrap; background: linear-gradient(100deg, #fff 60%, #e2fbf5); border-radius: 22px; padding: 22px 24px; box-shadow: 0 6px 24px rgba(15, 23, 42, .04); }
    .avatar { width: 84px; height: 84px; display: grid; place-items: center; border-radius: 50%; background: #d8f8f0; font-size: 42px; border: 3px solid #fff; box-shadow: 0 0 0 2px #bfeee3; }
    .text { flex: 1; min-width: 200px; }
    .text h1 { font-size: 28px; font-weight: 800; }
    .text p { margin: 4px 0 0; color: #475569; font-size: 14px; }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; }
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 12px 18px; border-radius: 12px; font: 700 13px 'Inter', sans-serif; text-decoration: none; white-space: nowrap; }
    .btn.teal { background: #14b8a6; color: #fff; box-shadow: 0 8px 18px #14b8a52e; }
    .btn.soft { background: #dfe8fc; color: #12304a; }
    .tabs { display: flex; gap: 6px; padding: 8px; background: #fff; border-radius: 20px; box-shadow: 0 6px 24px rgba(15, 23, 42, .04); overflow-x: auto; }
    .tabs a { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 12px 16px; border-radius: 14px; color: #334155; font: 600 14px 'Inter', sans-serif; text-decoration: none; white-space: nowrap; }
    .tabs a.on { background: #14b8a6; color: #fff; box-shadow: 0 8px 16px #14b8a62e; }
  `],
  template: `
    <a class="back" routerLink="/patients">← Volver a Pacientes</a>

    <header class="card">
      <div class="avatar" aria-hidden="true">{{ emoji(patient()?.species) }}</div>
      <div class="text">
        <h1>{{ name() }}</h1>
        <p>{{ patient()?.species ? label(patient()?.species) : subtitle() }}</p>
      </div>
      @if (petId()) {
        <div class="actions">
          <a class="btn soft" [routerLink]="['/patients', petId(), 'schedule']" [queryParams]="query()"><mat-icon>event_available</mat-icon>Agendar Cita</a>
          <a class="btn teal" [routerLink]="['/patients', petId(), 'attention']" [queryParams]="query()"><mat-icon>add_circle_outline</mat-icon>Registrar atención</a>
        </div>
      }
    </header>

    <nav class="tabs" aria-label="Secciones del paciente">
      <a [routerLink]="['/patients', petId()]" [queryParams]="query()"><mat-icon>grid_view</mat-icon>Resumen</a>
      <a [routerLink]="['/patients', petId()]" [queryParams]="query('history')"><mat-icon>assignment</mat-icon>Historial clínico</a>
      <a [routerLink]="['/patients', petId()]" [queryParams]="query('evolution')"><mat-icon>trending_up</mat-icon>Evolución</a>
      <a [class.on]="active() === 'medication'" [routerLink]="['/medication/patients', petId()]" [queryParams]="{ clinicId: clinicId() }"><mat-icon>medication</mat-icon>Medicación</a>
      <a [class.on]="active() === 'nutrition'" [routerLink]="['/nutrition/patients', petId()]" [queryParams]="{ clinicId: clinicId() }"><mat-icon>restaurant</mat-icon>Plan alimentario</a>
    </nav>
  `,
})
export class PatientHeaderComponent {
  private readonly context = inject(PatientContextService);

  readonly petId = input.required<string>();
  readonly clinicId = input<string>('');
  readonly active = input<'medication' | 'nutrition'>('medication');
  readonly subtitle = input<string>('Paciente');

  protected readonly emoji = speciesEmoji;
  protected readonly label = (s: string | undefined) => speciesLabel(s ?? '');
  protected readonly patient = computed(() => this.context.patient(this.petId()));
  protected readonly name = computed(() => this.patient()?.name || shortId(this.petId()));

  protected query(tab?: string): Record<string, string> {
    const p = this.patient();
    const base: Record<string, string> = { clinicId: this.clinicId(), name: p?.name ?? '', species: p?.species ?? '' };
    return tab ? { ...base, tab } : base;
  }
}
