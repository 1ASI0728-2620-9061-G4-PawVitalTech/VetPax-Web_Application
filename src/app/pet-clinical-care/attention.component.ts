import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import { AppointmentService } from '../appointment-management/appointment.service';
import { addDays, formatShort, toApiDate } from '../shared/date-es';
import { ClinicalService } from './clinical.service';
import { MatIconModule } from '@angular/material/icon';
import { speciesEmoji, speciesLabel } from '../shared/species';
import { AuthService } from '../auth/auth.service';
import { userDisplayName } from '../shared/user-claims';

@Component({
  selector: 'app-clinical-attention',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, MatIconModule],
  templateUrl: './attention.component.html',
  styleUrl: './clinical.css',
})
export class AttentionComponent implements OnInit {
  private readonly builder = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ClinicalService);
  private readonly appointmentsApi = inject(AppointmentService);
  appointmentOptions: { id: string; label: string; done: boolean; reason: string }[] = [];
  loadingAppointments = false;
  petId = '';
  clinicId = '';
  name = '';
  species = '';
  readonly speciesEmoji = speciesEmoji;
  readonly speciesLabel = speciesLabel;
  readonly vetName = userDisplayName(inject(AuthService).accessToken);
  saving = false;
  error = '';
  readonly form = this.builder.nonNullable.group({
    attentionDay: ['', Validators.required],
    attentionTime: ['', Validators.required],
    reason: ['', [Validators.required, Validators.maxLength(500)]],
    diagnosis: ['', Validators.required],
    treatmentSummary: ['', Validators.required],
    observations: [''],
    appointmentId: [''],
    indicators: this.builder.array<FormGroup>([]),
  });

  get indicators(): FormArray { return this.form.controls.indicators; }

  ngOnInit(): void {
    this.petId = this.route.snapshot.paramMap.get('petId') || '';
    this.clinicId = this.route.snapshot.queryParamMap.get('clinicId') || '';
    this.name = this.route.snapshot.queryParamMap.get('name') || 'Paciente';
    this.loadAppointments();
    this.species = this.route.snapshot.queryParamMap.get('species') || '';
    const now = new Date();
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
    const iso = local.toISOString();
    this.form.controls.attentionDay.setValue(iso.slice(0, 10));
    this.form.controls.attentionTime.setValue(iso.slice(11, 16));
  }

  private loadAppointments(): void {
    if (!this.clinicId || !this.petId) return;
    this.loadingAppointments = true;
    const base = new Date();
    const weeks = [-2, -1, 0];
    const nowStr = `${toApiDate(base)} ${String(base.getHours()).padStart(2, '0')}:${String(base.getMinutes()).padStart(2, '0')}`;
    forkJoin(
      weeks.map((w) =>
        this.appointmentsApi
          .agenda(this.clinicId, toApiDate(addDays(base, w * 7)), toApiDate(addDays(base, w * 7 + 6)))
          .pipe(catchError(() => of(null))),
      ),
    ).subscribe((results) => {
      this.loadingAppointments = false;
      const mine = results
        .flatMap((r) => r?.appointments ?? [])
        .filter((a) => a.petId === this.petId && (a.status.toLowerCase() === 'attended' || (a.status.toLowerCase() === 'pending' && `${a.date} ${a.startTime.slice(0, 5)}` <= nowStr)));
      const pending = mine.filter((a) => a.status.toLowerCase() === 'pending')
        .sort((x, y) => `${x.date} ${x.startTime}`.localeCompare(`${y.date} ${y.startTime}`));
      const attended = mine.filter((a) => a.status.toLowerCase() === 'attended')
        .sort((x, y) => `${y.date} ${y.startTime}`.localeCompare(`${x.date} ${x.startTime}`));
      const todayStr = toApiDate(base);
      const nowMin = base.getHours() * 60 + base.getMinutes();
      const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
      this.appointmentOptions = [...pending, ...attended].map((a) => {
        const done = a.status.toLowerCase() === 'attended';
        const day = a.date === todayStr ? 'Hoy' : formatShort(a.date);
        const live = !done && a.date === todayStr && nowMin >= toMin(a.startTime) && nowMin < toMin(a.endTime);
        const tag = done ? ' · Ya atendida' : live ? ' · En curso ahora' : ' · Sin atender';
        return { id: a.appointmentId, done, reason: a.reason, label: `${day} ${a.startTime.slice(0, 5)} — ${a.endTime.slice(0, 5)} · ${a.reason}${tag}` };
      });
      const current = pending.find((a) => a.date === todayStr && nowMin >= toMin(a.startTime) && nowMin < toMin(a.endTime))
        ?? pending.find((a) => a.date === todayStr);
      if (current) {
        this.form.controls.appointmentId.setValue(current.appointmentId);
        this.onAppointmentPick();
      }
    });
  }

  onAppointmentPick(): void {
    const option = this.appointmentOptions.find((o) => o.id === this.form.controls.appointmentId.value);
    if (option && !this.form.controls.reason.value.trim()) this.form.controls.reason.setValue(option.reason);
  }

  addIndicator(): void {
    this.indicators.push(this.builder.nonNullable.group({
      name: ['', Validators.required],
      value: [0, Validators.required],
      unit: ['', Validators.required],
    }));
  }

  removeIndicator(index: number): void { this.indicators.removeAt(index); }

  submit(): void {
    if (this.form.invalid || !this.clinicId || this.saving) {
      this.form.markAllAsTouched();
      if (!this.clinicId) this.error = 'Falta la clínica. Abre este formulario desde el listado de pacientes.';
      return;
    }
    const raw = this.form.getRawValue();
    const date = new Date(`${raw.attentionDay}T${raw.attentionTime}`);
    if (Number.isNaN(date.getTime())) { this.error = 'La fecha de atención no es válida.'; return; }
    if (![raw.reason, raw.diagnosis, raw.treatmentSummary].every(value => value.trim().length > 0)) {
      this.error = 'Completa el motivo, diagnóstico y tratamiento sin dejar campos en blanco.';
      return;
    }
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (raw.appointmentId.trim() && !uuidPattern.test(raw.appointmentId.trim())) {
      this.error = 'El ID de cita debe tener el formato UUID correcto.';
      return;
    }
    if (raw.indicators.some(i => !i['name'].trim() || !i['unit'].trim() || !Number.isFinite(Number(i['value'])))) {
      this.error = 'Revisa el nombre, valor y unidad de cada indicador.';
      return;
    }
    this.saving = true;
    this.error = '';
    this.api.registerAttention(this.petId, this.clinicId, {
      attentionDate: date.toISOString(),
      reason: raw.reason.trim(),
      diagnosis: raw.diagnosis.trim(),
      treatmentSummary: raw.treatmentSummary.trim(),
      observations: raw.observations.trim(),
      indicators: raw.indicators.map(i => ({ name: i['name'].trim(), value: Number(i['value']), unit: i['unit'].trim() })),
    }, raw.appointmentId).pipe(finalize(() => this.saving = false)).subscribe({
      next: () => void this.router.navigate(['/patients', this.petId], {
        queryParams: { clinicId: this.clinicId, name: this.name, species: this.species },
      }),
      error: err => {
        this.error = err.status === 403 ? 'No tienes autorización para registrar atenciones en esta clínica.'
          : err.status === 400 ? 'Revisa los campos y las reglas del backend (fecha, clínica y paciente).'
          : 'No se pudo registrar la atención. Comprueba la conexión con la API.';
      },
    });
  }
}
