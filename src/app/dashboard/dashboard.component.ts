import { Component, OnInit, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { finalize, forkJoin, map, of, switchMap } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { AppointmentService } from '../appointment-management/appointment.service';
import { AgendaAppointment } from '../appointment-management/appointment.models';
import { ClinicService } from '../clinic-management/clinic.service';
import { CareDirectoryService } from '../shared/care/care-directory.service';
import { PatientSummary } from '../shared/care/care.models';
import { ClinicContextService } from '../shared/clinic-context.service';
import { addDays, formatLong, formatShort, toApiDate } from '../shared/date-es';
import { speciesEmoji, speciesLabel } from '../shared/species';
import { userDisplayName, userSub } from '../shared/user-claims';
import { AdminOverviewComponent } from './admin-overview.component';

interface ListAppointment extends AgendaAppointment { slots: number; }
interface QuickLink { title: string; description: string; path: string; icon: string; }

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [AdminOverviewComponent, RouterLink, MatIconModule],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css',
})
export class DashboardComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly clinicContext = inject(ClinicContextService);
  private readonly directory = inject(CareDirectoryService);
  private readonly appointments = inject(AppointmentService);
  private readonly clinicService = inject(ClinicService);

  readonly speciesEmoji = speciesEmoji;
  readonly speciesLabel = speciesLabel;
  readonly formatShort = formatShort;

  readonly isVeterinarian = this.auth.hasRole('veterinarian');
  readonly isAdministrator = this.auth.hasRole('clinic_administrator');
  readonly userName = userDisplayName(this.auth.accessToken);
  readonly todayLabel = formatLong(new Date());

  loading = false;
  error = '';
  clinicName = '';
  clinicId = '';
  clinicCount = 0;
  vetCount = 0;
  patients: PatientSummary[] = [];
  agenda: AgendaAppointment[] = [];
  listDay: 'today' | 'tomorrow' = 'today';
  showCancelled = false;

  readonly quickLinks: QuickLink[] = [
    { title: 'Pacientes', description: 'Expedientes, historial y evolución.', path: '/patients', icon: '🐾' },
    { title: 'Agenda', description: 'Citas de la semana.', path: '/agenda', icon: '📅' },
    { title: 'Medicación', description: 'Tratamientos prescritos.', path: '/medication', icon: '💊' },
    { title: 'Nutrición', description: 'Planes alimentarios.', path: '/nutrition', icon: '🥣' },
  ];

  get greeting(): string {
    const hour = new Date().getHours();
    const base = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
    return this.userName ? `${base}, ${this.userName}` : base;
  }

  private dayKey(offset: number): string { return toApiDate(addDays(new Date(), offset)); }
  private byTime = (a: AgendaAppointment, b: AgendaAppointment): number => a.startTime.localeCompare(b.startTime);

  private forDay(offset: number): AgendaAppointment[] {
    const key = this.dayKey(offset);
    return this.agenda.filter((a) => a.date === key).sort(this.byTime);
  }

  private isCancelled(a: AgendaAppointment): boolean { return a.status.toLowerCase() === 'cancelled'; }

  private mergeConsecutive(list: AgendaAppointment[]): ListAppointment[] {
    const out: ListAppointment[] = [];
    for (const a of list) {
      const last = out[out.length - 1];
      if (last && last.petId === a.petId && last.veterinarianId === a.veterinarianId
        && last.status.toLowerCase() === a.status.toLowerCase() && (last.reason ?? '') === (a.reason ?? '')
        && last.endTime.slice(0, 5) === a.startTime.slice(0, 5)) {
        last.endTime = a.endTime;
        last.slots += 1;
      } else {
        out.push({ ...a, slots: 1 });
      }
    }
    return out;
  }

  private get todaySlots(): AgendaAppointment[] { return this.forDay(0).filter((a) => !this.isCancelled(a)); }
  get todayActive(): AgendaAppointment[] { return this.mergeConsecutive(this.todaySlots); } get todayPending(): AgendaAppointment[] { return this.todayActive.filter((a) => a.status.toLowerCase() === 'pending'); }
  get todayAttended(): number { return this.todayActive.filter((a) => a.status.toLowerCase() === 'attended').length; }
  get progress(): number { return this.todayActive.length ? Math.round((this.todayAttended / this.todayActive.length) * 100) : 0; }
  private get listRaw(): AgendaAppointment[] { return this.forDay(this.listDay === 'today' ? 0 : 1); }
  get cancelledCount(): number { return this.listRaw.filter((a) => this.isCancelled(a)).length; }
  get listItems(): ListAppointment[] {
    return this.mergeConsecutive(this.listRaw.filter((a) => this.showCancelled || !this.isCancelled(a)));
  }

  duration(a: ListAppointment): string {
    const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const total = toMin(a.endTime) - toMin(a.startTime);
    if (total <= 0) return '';
    const h = Math.floor(total / 60);
    const m = total % 60;
    return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
  }
  get nextAppointment(): AgendaAppointment | undefined {
    const now = new Date();
    const current = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    return this.todayPending.find((a) => a.startTime.slice(0, 5) >= current);
  }

  get recentPatients(): PatientSummary[] {
    return [...this.patients]
      .sort((a, b) => (b.lastAttentionDate ?? '').localeCompare(a.lastAttentionDate ?? ''))
      .slice(0, 5);
  }

  time(value: string): string { return value.slice(0, 5); }

  ampm(value: string): string { return Number(value.slice(0, 2)) < 12 ? 'AM' : 'PM'; }

  apptQuery(a: AgendaAppointment): Record<string, string> {
    return { clinicId: this.clinicId, name: a.petName ?? '', species: a.species ?? '' };
  }

  get minutesToNext(): number | null {
    const next = this.nextAppointment;
    if (!next) return null;
    const now = new Date();
    const [h, m] = next.startTime.split(':').map(Number);
    return Math.max(0, h * 60 + m - (now.getHours() * 60 + now.getMinutes()));
  }

  get hourBars(): { hour: number; pct: number }[] {
    const counts = new Map<number, number>();
    this.todaySlots.forEach((a) => {
      const h = Number(a.startTime.slice(0, 2));
      counts.set(h, (counts.get(h) ?? 0) + 1);
    });
    const max = Math.max(1, ...counts.values());
    return Array.from({ length: 8 }, (_, i) => ({ hour: 9 + i, pct: Math.round(((counts.get(9 + i) ?? 0) / max) * 100) }));
  }

  statusLabel(status: string): string {
    return ({ pending: 'Pendiente', attended: 'Atendida', cancelled: 'Cancelada' } as Record<string, string>)[status.toLowerCase()] ?? status;
  }

  ngOnInit(): void { this.load(); }

  load(): void {
    if (!this.isVeterinarian && !this.isAdministrator) return;
    this.loading = true;
    this.error = '';
    this.clinicContext.clinics().pipe(
      switchMap((clinics) => {
        this.clinicCount = clinics.length;
        if (!clinics.length) return of(null);
        const clinic = clinics[0];
        this.clinicId = clinic.clinicId;
        this.clinicName = clinic.name;
        return forkJoin({
          patients: this.isVeterinarian ? this.directory.listPatients(clinic.clinicId) : of([] as PatientSummary[]),
          agenda: this.isVeterinarian
            ? this.appointments.agenda(clinic.clinicId, this.dayKey(0), this.dayKey(1), userSub(this.auth.accessToken) || undefined).pipe(map((r) => r.appointments ?? []))
            : of([] as AgendaAppointment[]),
          vets: this.isAdministrator ? this.clinicService.veterinarians(clinic.clinicId) : of([]),
        });
      }),
      finalize(() => (this.loading = false)),
    ).subscribe({
      next: (result) => {
        if (!result) return;
        this.patients = result.patients;
        this.agenda = result.agenda;
        this.vetCount = result.vets.length;
      },
      error: (e: HttpErrorResponse) => {
        this.error = e.status === 401 ? 'La sesión expiró. Inicia sesión nuevamente.'
          : e.status === 403 ? 'Tu usuario no tiene una clínica asignada.'
            : 'No se pudo conectar con la API.';
      },
    });
  }

  patientQuery(p: PatientSummary): Record<string, string> {
    return { clinicId: this.clinicId, name: p.name, species: p.species ?? '', lastAttentionDate: p.lastAttentionDate ?? '' };
  }
}
