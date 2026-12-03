import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, DestroyRef, inject } from '@angular/core';
import { ClinicService } from '../clinic-management/clinic.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, filter, of } from 'rxjs';
import { RealtimeService } from '../core/realtime/realtime.service';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { AgendaAppointment, AppointmentDetail, ClinicDirectoryItem } from './appointment.models';
import { AppointmentService } from './appointment.service';
import { AuthService } from '../auth/auth.service';
import { userDisplayName, userSub } from '../shared/user-claims';
import { formatLong, formatRange, formatShort, fromApiDate, weekdayShort } from '../shared/date-es';

export interface AgendaBlock {
  appointment: AgendaAppointment;
  top: number;
  height: number;
  left: number;
  width: number;
}

@Component({
  selector: 'app-agenda',
  standalone: true,
  imports: [
    RouterLink,
    CommonModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatSnackBarModule,
  ],
  templateUrl: './agenda.component.html',
  styleUrl: './agenda.component.css',
})
export class AgendaComponent implements OnInit {
  private readonly appointments = inject(AppointmentService);
  private readonly auth = inject(AuthService);
  private readonly vetPalette = ['#14b8a6', '#2563eb', '#f59e0b', '#8b5cf6', '#ec4899', '#64748b'];
  private readonly clinicService = inject(ClinicService);
  private roster: { id: string; name: string }[] = [];
  hiddenVets = new Set<string>();
  private vetMap = new Map<string, { label: string; color: string }>();
  vetLegend: { id: string; label: string; color: string }[] = [];
  private readonly fb = inject(FormBuilder);
  private readonly snackBar = inject(MatSnackBar);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);

  clinics: ClinicDirectoryItem[] = [];
  selectedClinicId = '';
  weekStart = this.mondayOf(new Date());
  agenda: AgendaAppointment[] = [];
  selectedAppointment: AppointmentDetail | null = null;
  loading = true;
  detailLoading = false;
  saving = false;
  errorMessage = '';
  editingSchedule = false;
  showCancelled = false;

  toggleCancelled(): void {
    this.showCancelled = !this.showCancelled;
    this.rebuild();
  }

  readonly rescheduleForm = this.fb.nonNullable.group({
    date: ['', Validators.required],
    startTime: ['', Validators.required],
  });

  get weekDays(): Date[] {
    return Array.from({ length: 7 }, (_, index) => this.addDays(this.weekStart, index));
  }

  readonly hourHeight = 64;
  selectedPetName = '';

  longDate(value: string): string {
    const d = fromApiDate(value);
    return `${formatLong(d)} de ${d.getFullYear()}`;
  }
  view: 'calendar' | 'list' = 'calendar';
  columns: AgendaBlock[][] = [];
  hours: number[] = [];
  private gridStart = 8;

  readonly weekdayShort = weekdayShort;
  readonly formatShort = formatShort;

  get rangeLabel(): string { return formatRange(this.weekStart, this.weekEnd); }
  get bodyHeight(): number { return this.hours.length * this.hourHeight; }
  get pendingCount(): number {
    return this.weekDays.flatMap((day) => this.mergeConsecutive(this.appointmentsFor(day))).filter((a) => this.isPending(a.status)).length;
  }

  toggleVet(id: string): void {
    if (this.hiddenVets.has(id)) this.hiddenVets.delete(id); else this.hiddenVets.add(id);
    this.hiddenVets = new Set(this.hiddenVets);
    this.rebuild();
  }
  get listDays(): { day: Date; items: AgendaAppointment[] }[] {
    return this.weekDays.map((day) => ({ day, items: this.mergeConsecutive(this.appointmentsFor(day)) })).filter((d) => d.items.length);
  }

  dayTitle(day: Date): string {
    return new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }).format(day);
  }

  private minutes(value: string): number {
    const [h, m] = value.split(':').map(Number);
    return h * 60 + (m || 0);
  }

  vetColor(id: string): string {
    return this.vetMap.get(id)?.color ?? '#64748b';
  }

  vetName(id: string): string {
    return this.vetMap.get(id)?.label ?? `Veterinario ${id.slice(0, 4)}`;
  }

  private buildVetColors(): void {
    const me = userSub(this.auth.accessToken);
    const names = new Map(this.roster.map((v) => [v.id, v.name]));
    const ids = this.roster.map((v) => v.id);
    [...new Set(this.agenda.map((a) => a.veterinarianId))].sort().forEach((id) => { if (!ids.includes(id)) ids.push(id); });
    this.vetMap = new Map(
      ids.map((id, i) => [
        id,
        {
          label: names.get(id) || (me && id === me ? userDisplayName(this.auth.accessToken) || 'Tú' : `Veterinario ${i + 1}`),
          color: this.vetPalette[i % this.vetPalette.length],
        },
      ]),
    );
    this.vetLegend = ids.map((id) => ({ id, ...this.vetMap.get(id)! }));
  }

  private loadRoster(): void {
    this.roster = [];
    this.clinicService.veterinarians(this.selectedClinicId).pipe(catchError(() => of([]))).subscribe((result) => {
      const raw = result as unknown;
      const list = (Array.isArray(raw) ? raw : ((raw as { veterinarians?: unknown[] } | null)?.veterinarians ?? [])) as { veterinarianId: string; fullName?: string | null }[];
      this.roster = list.map((v) => ({ id: v.veterinarianId, name: v.fullName ?? '' }));
      this.rebuild();
    });
  }

  private rebuild(): void {
    this.buildVetColors();
    const starts = this.agenda.map((a) => Math.floor(this.minutes(a.startTime) / 60));
    const ends = this.agenda.map((a) => Math.ceil(this.minutes(a.endTime) / 60));
    this.gridStart = Math.min(8, ...starts);
    const gridEnd = Math.max(18, ...ends);
    this.hours = Array.from({ length: gridEnd - this.gridStart }, (_, i) => this.gridStart + i);
    this.columns = this.weekDays.map((day) => this.layout(day));
  }

  private mergeConsecutive(list: AgendaAppointment[]): AgendaAppointment[] {
    const merged: AgendaAppointment[] = [];
    for (const current of list) {
      let index = -1;
      for (let i = merged.length - 1; i >= 0; i--) {
        const m = merged[i];
        if (
          m.petId === current.petId &&
          m.veterinarianId === current.veterinarianId &&
          m.status === current.status &&
          m.reason === current.reason &&
          m.endTime.slice(0, 5) === current.startTime.slice(0, 5)
        ) { index = i; break; }
      }
      if (index >= 0) merged[index] = { ...merged[index], endTime: current.endTime };
      else merged.push({ ...current });
    }
    return merged;
  }

  isMine(veterinarianId: string): boolean {
    const me = userSub(this.auth.accessToken);
    return !!me && me === veterinarianId;
  }

  private layout(day: Date): AgendaBlock[] {
    const items = this.mergeConsecutive(this.appointmentsFor(day));
    const laneEnds: number[] = [];
    const placed = items.map((appointment) => {
      const start = this.minutes(appointment.startTime);
      const end = Math.max(this.minutes(appointment.endTime), start + 30);
      let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start);
      if (lane === -1) { lane = laneEnds.length; laneEnds.push(end); } else laneEnds[lane] = end;
      return { appointment, start, end, lane };
    });
    const lanes = Math.max(1, laneEnds.length);
    return placed.map(({ appointment, start, end, lane }) => ({
      appointment,
      top: ((start - this.gridStart * 60) / 60) * this.hourHeight,
      height: Math.max(36, ((end - start) / 60) * this.hourHeight - 4),
      left: (lane / lanes) * 100,
      width: 100 / lanes,
    }));
  }

  get weekEnd(): Date {
    return this.addDays(this.weekStart, 6);
  }

  ngOnInit(): void {
    this.realtime.events$
      .pipe(
        filter(event =>
          event.eventType === 'appointment.updated' ||
          event.eventType === 'clinical.attention.created'),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.loadAgenda(false));
    this.appointments.clinics().subscribe({
      next: (page) => {
        this.clinics = page.items;
        if (this.clinics.length) this.selectClinic(this.clinics[0].clinicId);
        else this.loading = false;
      },
      error: (error: HttpErrorResponse) => this.handleError(error),
    });
  }

  selectClinic(clinicId: string): void {
    this.selectedClinicId = clinicId;
    this.hiddenVets = new Set();
    this.loadRoster();
    this.closeDetail();
    this.loadAgenda();
  }

  previousWeek(): void {
    this.weekStart = this.addDays(this.weekStart, -7);
    this.loadAgenda();
  }

  nextWeek(): void {
    this.weekStart = this.addDays(this.weekStart, 7);
    this.loadAgenda();
  }

  today(): void {
    this.weekStart = this.mondayOf(new Date());
    this.loadAgenda();
  }

  appointmentsFor(day: Date): AgendaAppointment[] {
    const date = this.toApiDate(day);
    return this.agenda
      .filter((appointment) => appointment.date === date && (this.showCancelled || appointment.status.toLowerCase() !== 'cancelled') && !this.hiddenVets.has(appointment.veterinarianId))
      .sort((left, right) => left.startTime.localeCompare(right.startTime));
  }

  openDetail(appointmentId: string): void {
    this.detailLoading = true;
    this.editingSchedule = false;
    this.appointments.detail(appointmentId).subscribe({
      next: (appointment) => {
        this.selectedAppointment = appointment;
        this.selectedPetName = this.agenda.find((a) => a.appointmentId === appointment.appointmentId)?.petName ?? '';
        this.rescheduleForm.setValue({
          date: appointment.date,
          startTime: appointment.startTime.slice(0, 5),
        });
        this.detailLoading = false;
      },
      error: (error: HttpErrorResponse) => {
        const fromAgenda = this.agenda.find((a) => a.appointmentId === appointmentId);
        if (fromAgenda && (error.status === 403 || error.status === 404)) {
          // Cita de otro veterinario: el servidor no entrega el detalle, se muestra lo que trae la agenda.
          this.selectedAppointment = { ...fromAgenda, ownerId: '', createdAt: '', updatedAt: '' };
          this.selectedPetName = fromAgenda.petName ?? '';
          this.detailLoading = false;
          return;
        }
        this.detailLoading = false;
        this.notifyError(error);
      },
    });
  }

  closeDetail(): void {
    this.selectedAppointment = null;
    this.editingSchedule = false;
  }

  cancelAppointment(): void {
    const appointment = this.selectedAppointment;
    if (!appointment || this.saving || !window.confirm('¿Cancelar esta cita veterinaria?')) return;
    this.saving = true;
    this.appointments.cancel(appointment.appointmentId).subscribe({
      next: () => {
        this.saving = false;
        this.closeDetail();
        this.loadAgenda();
        this.snackBar.open('Cita cancelada correctamente.', 'Cerrar', {
          duration: 3500,
          panelClass: 'success-snackbar',
        });
      },
      error: (error: HttpErrorResponse) => {
        this.saving = false;
        this.notifyError(error);
      },
    });
  }

  saveReschedule(): void {
    const appointment = this.selectedAppointment;
    if (!appointment || this.rescheduleForm.invalid || this.saving) {
      this.rescheduleForm.markAllAsTouched();
      return;
    }
    this.saving = true;
    const value = this.rescheduleForm.getRawValue();
    this.appointments
      .reschedule(appointment.appointmentId, {
        operation: 'reschedule',
        date: value.date,
        startTime: `${value.startTime}:00`,
      })
      .subscribe({
        next: (updated) => {
          this.selectedAppointment = updated;
          this.editingSchedule = false;
          this.saving = false;
          this.loadAgenda(false);
          this.snackBar.open('Cita reprogramada correctamente.', 'Cerrar', {
            duration: 3500,
            panelClass: 'success-snackbar',
          });
        },
        error: (error: HttpErrorResponse) => {
          this.saving = false;
          this.notifyError(error);
        },
      });
  }

  isPending(status: string): boolean {
    return status.toLowerCase() === 'pending';
  }

  statusLabel(status: string): string {
    const labels: Record<string, string> = {
      pending: 'Programada',
      attended: 'Atendida',
      cancelled: 'Cancelada',
    };
    return labels[status.toLowerCase()] ?? status;
  }

  statusClass(status: string): string {
    return status.toLowerCase();
  }

  isToday(day: Date): boolean {
    return this.toApiDate(day) === this.toApiDate(new Date());
  }

  formatTime(value: string): string {
    return value.slice(0, 5);
  }

  private loadAgenda(showLoader = true): void {
    if (!this.selectedClinicId) return;
    if (showLoader) this.loading = true;
    this.errorMessage = '';
    this.appointments
      .agenda(this.selectedClinicId, this.toApiDate(this.weekStart), this.toApiDate(this.weekEnd))
      .subscribe({
        next: (agenda) => {
          this.agenda = agenda.appointments;
          this.rebuild();
          this.loading = false;
        },
        error: (error: HttpErrorResponse) => this.handleError(error),
      });
  }

  private mondayOf(value: Date): Date {
    const date = new Date(value.getFullYear(), value.getMonth(), value.getDate());
    const day = date.getDay() || 7;
    date.setDate(date.getDate() - day + 1);
    return date;
  }

  private addDays(value: Date, days: number): Date {
    return new Date(value.getFullYear(), value.getMonth(), value.getDate() + days);
  }

  private toApiDate(value: Date): string {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private handleError(error: HttpErrorResponse): void {
    this.loading = false;
    this.errorMessage = this.errorText(error);
  }

  private notifyError(error: HttpErrorResponse): void {
    this.snackBar.open(this.errorText(error), 'Cerrar', {
      duration: 5000,
      panelClass: 'error-snackbar',
    });
  }

  private errorText(error: HttpErrorResponse): string {
    if (error.status === 403)
      return 'La agenda solo está disponible para veterinarios vinculados a la clínica.';
    if (error.status === 404) return 'La cita solicitada ya no está disponible.';
    if (error.status === 409) return 'El nuevo horario entra en conflicto con otra cita (del veterinario o de la mascota).';
    return typeof error.error?.message === 'string'
      ? error.error.message
      : 'No fue posible consultar la agenda.';
  }
}
