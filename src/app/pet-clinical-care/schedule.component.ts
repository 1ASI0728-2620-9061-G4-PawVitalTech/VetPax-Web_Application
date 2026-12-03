import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, map, of } from 'rxjs';
import { AvailabilitySlot } from '../appointment-management/appointment.models';
import { AppointmentService } from '../appointment-management/appointment.service';
import { AuthService } from '../auth/auth.service';
import { ClinicService } from '../clinic-management/clinic.service';
import { dayBreaks, toMinutes } from '../clinic-management/clinic-break';
import { OpeningHours } from '../clinic-management/clinic.models';
import { PatientContextService } from '../shared/care/patient-context.service';
import { ClinicContextService } from '../shared/clinic-context.service';
import { toApiDate } from '../shared/date-es';
import { speciesEmoji, speciesLabel } from '../shared/species';
import { userDisplayName, userSub } from '../shared/user-claims';
import { Patient } from './clinical.models';
import { ClinicalService } from './clinical.service';

@Component({
    selector: 'app-clinical-schedule',
    standalone: true,
    imports: [CommonModule, ReactiveFormsModule, RouterLink, MatIconModule],
    styleUrl: './clinical.css',
    template: `
    <section class="at">
      @if (petId) {
        <a class="pd-back" [routerLink]="['/patients', petId]" [queryParams]="patientQuery">← Volver a Pacientes</a>
      } @else {
        <a class="pd-back" routerLink="/agenda">← Volver a Agenda</a>
      }

      <header class="pd-card pd-head at-head">
        <div class="pd-avatar" aria-hidden="true">{{ petId ? speciesEmoji(species) : '📅' }}</div>
        <div class="pd-head-text">
          <h1>{{ petId ? name : 'Nueva cita' }}</h1>
          <div class="pd-chips">
            @if (petId) { <span class="chip blue">{{ species ? speciesLabel(species) : 'Especie no informada' }}</span> }
            <span class="chip mint">Agendando nueva cita</span>
          </div>
        </div>
        @if (petId) {
          <div class="pd-actions">
            <span class="pd-btn teal"><mat-icon aria-hidden="true">event_available</mat-icon>Agendar Cita</span>
            <a class="pd-btn soft" [routerLink]="['/patients', petId, 'attention']" [queryParams]="patientQuery"><mat-icon aria-hidden="true">edit_note</mat-icon>Registrar atención</a>
          </div>
        }
      </header>

      @if (petId) {
        <nav class="pd-tabs" aria-label="Secciones del paciente">
          <a [routerLink]="['/patients', petId]" [queryParams]="patientQuery">Resumen</a>
          <a [routerLink]="['/patients', petId]" [queryParams]="tabQuery('history')">Historial clínico</a>
          <a [routerLink]="['/patients', petId]" [queryParams]="tabQuery('evolution')">Evolución</a>
          <a [routerLink]="['/medication/patients', petId]" [queryParams]="{ clinicId: clinicId }">Medicación</a>
          <a [routerLink]="['/nutrition/patients', petId]" [queryParams]="{ clinicId: clinicId }">Plan alimentario</a>
        </nav>
      }

      <form class="pd-card at-form" [formGroup]="form" (ngSubmit)="submit()">
        <span class="at-eyebrow">Consulta externa &amp; seguimiento</span>
        <h2>Agendar cita médica</h2>
        <p class="at-sub">Programación de nuevas consultas médicas. Los horarios mostrados son los libres del veterinario elegido.</p>

        <div class="at-row">
          <label>Paciente asignado <b>*</b>
            @if (petId) {
              <input [value]="name" readonly />
            } @else {
              <select formControlName="petId">
                <option value="">Selecciona un paciente</option>
                @for (p of patients; track p.petId) { <option [value]="p.petId">{{ p.name }}</option> }
              </select>
            }
          </label>
          <label>Veterinario <b>*</b>
            <select formControlName="veterinarianId">
              <option value="">{{ vets.length ? 'Selecciona un veterinario' : 'Sin veterinarios vinculados' }}</option>
              @for (v of vets; track v.id) { <option [value]="v.id">{{ v.label }}</option> }
            </select>
          </label>
        </div>

        <div class="at-row">
          <label>Fecha de atención <b>*</b>
            <input type="date" formControlName="date" [min]="today" />
          </label>
          <label>Duración por cita
            <input [value]="duration ? duration + ' minutos (definida por el sistema)' : '—'" readonly />
          </label>
        </div>

        <div>
          <span class="sl-title">Horarios <b>*</b> <small class="sl-hint">Puedes elegir varios: se agenda una cita por cada horario.</small></span>
          @if (loadingSlots) {
            <p class="at-empty">Consultando horarios libres…</p>
          } @else if (slotsError) {
            <p class="feedback" role="alert">{{ slotsError }}</p>
          } @else if (!form.value.veterinarianId) {
            <p class="at-empty">Elige un veterinario para ver sus horarios libres.</p>
          } @else if (!slots.length) {
            <p class="at-empty">No hay horarios libres para esta fecha. Prueba otra fecha u otro veterinario.</p>
          } @else {
            <div class="sl-grid">
              @for (s of slots; track s.startTime) {
                <button type="button" class="sl-slot" [class.on]="isPicked(s)" [attr.aria-pressed]="isPicked(s)" (click)="pick(s)">{{ s.startTime.slice(0, 5) }}</button>
              }
            </div>
          }
        </div>

        <label>Motivo clínico de la consulta <b>*</b>
          <textarea rows="3" formControlName="reason" placeholder="Ej. Control analítico y revisión de presión arterial"></textarea>
        </label>

        @if (selected.length) {
          <div class="sl-ok">
            <mat-icon aria-hidden="true">event_available</mat-icon>
            <div>
              <strong>Disponibilidad de agenda confirmada</strong>
              <p>Se {{ selected.length === 1 ? 'agendará 1 cita' : 'agendarán ' + selected.length + ' citas' }} de {{ duration }} min: {{ selectedLabel }}{{ timeZone ? ' (' + timeZone + ')' : '' }}.</p>
            </div>
          </div>
        }

        @if (error) { <p class="feedback" role="alert">{{ error }}</p> }

        <footer class="at-actions">
          <a class="pd-btn soft" [routerLink]="petId ? ['/patients', petId] : ['/agenda']" [queryParams]="petId ? patientQuery : {}">Cancelar</a>
          <button class="pd-btn teal" type="submit" [disabled]="saving || form.invalid || !clinicId || !selected.length">
            <mat-icon aria-hidden="true">check_circle_outline</mat-icon>{{ saving ? 'Guardando...' : (selected.length > 1 ? 'Guardar ' + selected.length + ' citas' : 'Guardar cita') }}
          </button>
        </footer>
      </form>
    </section>
  `,
})
export class ScheduleComponent implements OnInit {
    private readonly fb = inject(FormBuilder);
    private readonly route = inject(ActivatedRoute);
    private readonly router = inject(Router);
    private readonly appointments = inject(AppointmentService);
    private readonly clinicService = inject(ClinicService);
    private readonly clinicContext = inject(ClinicContextService);
    private readonly patientContext = inject(PatientContextService);
    private readonly clinical = inject(ClinicalService);
    private readonly auth = inject(AuthService);

    readonly speciesEmoji = speciesEmoji;
    readonly speciesLabel = speciesLabel;
    readonly today = toApiDate(new Date());

    petId = '';
    clinicId = '';
    name = '';
    species = '';
    patients: Patient[] = [];
    vets: { id: string; label: string }[] = [];
    slots: AvailabilitySlot[] = [];
    private openingHours: OpeningHours[] = [];
    selected: string[] = [];
    duration = 0;
    timeZone = '';
    loadingSlots = false;
    slotsError = '';
    saving = false;
    error = '';

    readonly form = this.fb.nonNullable.group({
        petId: ['', Validators.required],
        veterinarianId: ['', Validators.required],
        date: [this.today, Validators.required],
        reason: ['', [Validators.required, Validators.maxLength(500)]],
    });

    get patientQuery(): Record<string, string> {
        return { clinicId: this.clinicId, name: this.name, species: this.species };
    }

    tabQuery(tab: string): Record<string, string> {
        return { ...this.patientQuery, tab };
    }

    get selectedLabel(): string {
        return [...this.selected].sort().map((t) => t.slice(0, 5)).join(', ');
    }

    isPicked(slot: AvailabilitySlot): boolean {
        return this.selected.includes(slot.startTime);
    }

    pick(slot: AvailabilitySlot): void {
        this.selected = this.isPicked(slot)
            ? this.selected.filter((t) => t !== slot.startTime)
            : [...this.selected, slot.startTime];
    }

    ngOnInit(): void {
        this.petId = this.route.snapshot.paramMap.get('petId') ?? '';
        const known = this.petId ? this.patientContext.patient(this.petId) : undefined;
        this.name = this.route.snapshot.queryParamMap.get('name') || known?.name || 'Paciente';
        this.species = this.route.snapshot.queryParamMap.get('species') || known?.species || '';
        if (this.petId) this.form.controls.petId.setValue(this.petId);
        this.form.controls.veterinarianId.valueChanges.subscribe(() => this.loadSlots());
        this.form.controls.date.valueChanges.subscribe(() => this.loadSlots());
        this.form.controls.petId.valueChanges.subscribe(() => this.loadSlots());

        const fromUrl = this.route.snapshot.queryParamMap.get('clinicId') ?? '';
        if (fromUrl) {
            this.clinicId = fromUrl;
            this.start();
        } else {
            this.clinicContext.clinics().subscribe({
                next: (clinics) => {
                    this.clinicId = clinics[0]?.clinicId ?? '';
                    if (this.clinicId) this.start();
                    else this.error = 'No hay clínicas disponibles para agendar citas.';
                },
                error: () => (this.error = 'No se pudo consultar la clínica.'),
            });
        }
    }

    private start(): void {
        this.clinicService.get(this.clinicId).subscribe({
            next: (c) => {
                this.openingHours = c.openingHours ?? [];
                if (this.slots.length) this.loadSlots();
            },
            error: () => undefined,
        });
        if (!this.petId) {
            this.clinical.patients(this.clinicId).subscribe({
                next: (r) => (this.patients = r.patients ?? []),
                error: () => (this.error = 'No se pudo consultar la lista de pacientes.'),
            });
        }
        this.clinicService.veterinarians(this.clinicId).subscribe({
            next: (result) => {
                const raw = result as unknown;
                const list = (Array.isArray(raw) ? raw : ((raw as { veterinarians?: unknown[] })?.veterinarians ?? [])) as { veterinarianId: string; fullName?: string | null }[];
                const me = userSub(this.auth.accessToken);
                this.vets = list.map((v, i) => ({
                    id: v.veterinarianId,
                    label: v.fullName || (me && v.veterinarianId === me ? userDisplayName(this.auth.accessToken) || 'Yo' : `Veterinario ${i + 1}`),
                }));
                const mine = this.vets.find((v) => v.id === me) ?? this.vets[0];
                if (mine) this.form.controls.veterinarianId.setValue(mine.id);
            },
            error: () => (this.error = 'No se pudo consultar los veterinarios de la clínica.'),
        });
    }

    loadSlots(): void {
        const { veterinarianId, date, petId } = this.form.getRawValue();
        this.slots = [];
        this.selected = [];
        this.duration = 0;
        this.slotsError = '';
        if (!this.clinicId || !veterinarianId || !date) return;
        this.loadingSlots = true;
        this.appointments.availability(this.clinicId, veterinarianId, date, petId || undefined).pipe(finalize(() => (this.loadingSlots = false))).subscribe({
            next: (r) => {
                this.duration = Number(r.durationMinutes) || 0;
                this.slots = this.withoutBreak(r.slots ?? [], date);
                this.timeZone = r.timeZoneId ?? '';
            },
            error: (e: HttpErrorResponse) => {
                this.slotsError = e.status === 403 ? 'No tienes autorización para consultar esta agenda.' : 'No se pudieron consultar los horarios libres.';
            },
        });
    }

    /** Quita los horarios que se cruzan con el refrigerio de la clínica. */
    private withoutBreak(slots: AvailabilitySlot[], date: string): AvailabilitySlot[] {
        const [y, m, d] = date.split('-').map(Number);
        const rests = dayBreaks(this.openingHours, new Date(y, m - 1, d).getDay());
        if (!rests.length) return slots;
        return slots.filter((s) => {
            const a = toMinutes(s.startTime);
            const b = s.endTime ? toMinutes(s.endTime) : a + (this.duration || 30);
            return !rests.some((r) => a < toMinutes(r.end) && b > toMinutes(r.start));
        });
    }

    submit(): void {
        if (this.form.invalid || this.saving || !this.clinicId || !this.selected.length) {
            this.form.markAllAsTouched();
            return;
        }
        const v = this.form.getRawValue();
        const times = [...this.selected].sort();
        this.saving = true;
        this.error = '';
        forkJoin(
            times.map((startTime) =>
                this.appointments
                    .schedule({ petId: v.petId, clinicId: this.clinicId, veterinarianId: v.veterinarianId, date: v.date, startTime, reason: v.reason.trim() })
                    .pipe(
                        map(() => ({ startTime, ok: true, status: 0 })),
                        catchError((e: HttpErrorResponse) => of({ startTime, ok: false, status: e.status })),
                    ),
            ),
        )
            .pipe(finalize(() => (this.saving = false)))
            .subscribe((results) => {
                const failed = results.filter((r) => !r.ok);
                if (!failed.length) {
                    void this.router.navigate(['/agenda']);
                    return;
                }
                const done = results.length - failed.length;
                const hours = failed.map((f) => f.startTime.slice(0, 5)).join(', ');
                const reason = failed.some((f) => f.status === 409) ? `ya no están disponibles: ${hours}. El horario se ocupó o la mascota ya tiene otra cita a esa hora (con otro veterinario).`
                    : failed.some((f) => f.status === 403) ? 'no tienes autorización para agendar citas en esta clínica.'
                        : failed.some((f) => f.status === 400) ? `revisa los datos de: ${hours}.`
                            : `no se pudieron agendar: ${hours}. Comprueba la conexión con la API.`;
                this.error = (done ? `Se agendó ${done === 1 ? '1 cita' : done + ' citas'}, pero ` : 'No se agendó: ') + reason;
                this.loadSlots();
            });
    }
}