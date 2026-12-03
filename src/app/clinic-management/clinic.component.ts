import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject } from '@angular/core';
import {
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { ActivatedRoute } from '@angular/router';
import { forkJoin } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { userDisplayName, userSub } from '../shared/user-claims';
import {
  ClinicDirectoryItem,
  ClinicProfile,
  ClinicVeterinarian,
  UpdateClinicProfile,
} from './clinic.models';
import { ClinicService } from './clinic.service';
import { dayBreaks, dayRanges } from './clinic-break';

/** Lunes a domingo. El número es el DayOfWeek de la API (0 = domingo). */
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const LABELS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const ENGLISH = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

type ScheduleGroup = FormGroup<{
  open: FormControl<boolean>;
  openTime: FormControl<string>;
  closeTime: FormControl<string>;
  breakOn: FormControl<boolean>;
  breakStart: FormControl<string>;
  breakEnd: FormControl<string>;
}>;
type Mode = 'view' | 'edit' | 'create';

@Component({
  selector: 'app-clinic',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatIconModule, MatProgressSpinnerModule, MatSnackBarModule],
  templateUrl: './clinic.component.html',
  styleUrl: './clinic.component.css',
})
export class ClinicComponent implements OnInit {
  private readonly clinicService = inject(ClinicService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly snackBar = inject(MatSnackBar);
  private readonly route = inject(ActivatedRoute);

  readonly canManage = this.auth.hasRole('clinic_administrator');
  readonly labels = LABELS;

  clinics: ClinicDirectoryItem[] = [];
  search = '';
  clinic: ClinicProfile | null = null;
  veterinarians: ClinicVeterinarian[] = [];
  selectedClinicId = '';
  mode: Mode = 'view';
  loading = true;
  saving = false;
  linking = false;
  errorMessage = '';
  scheduleError = '';

  readonly profileForm = this.fb.nonNullable.group({
    name: ['', Validators.required],
    address: ['', Validators.required],
    phone: [''],
    contactEmail: ['', Validators.email],
    schedule: this.fb.array<ScheduleGroup>([]),
  });
  readonly veterinarianForm = this.fb.nonNullable.group({
    veterinarianId: [
      '',
      [
        Validators.required,
        Validators.pattern(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i),
      ],
    ],
  });

  get schedule(): FormArray<ScheduleGroup> {
    return this.profileForm.controls.schedule;
  }

  get showList(): boolean {
    return this.canManage || this.clinics.length > 1;
  }

  get filtered(): ClinicDirectoryItem[] {
    const q = this.search.trim().toLowerCase();
    return q
      ? this.clinics.filter((c) => `${c.name} ${c.address}`.toLowerCase().includes(q))
      : this.clinics;
  }

  get weekRows(): {
    label: string;
    today: boolean;
    hours: { open: string; close: string }[];
    rest: string;
  }[] {
    const today = new Date().getDay();
    return ORDER.map((day, i) => {
      const ranges = dayRanges(this.clinic?.openingHours, day);
      const rest = dayBreaks(this.clinic?.openingHours, day)[0];
      return {
        label: LABELS[i],
        today: day === today,
        hours: ranges.length ? [{ open: ranges[0].open, close: ranges[ranges.length - 1].close }] : [],
        rest: rest ? `${rest.start} — ${rest.end}` : '',
      };
    });
  }

  get openDays(): number {
    return this.weekRows.filter((r) => r.hours.length).length;
  }

  ngOnInit(): void {
    const query = this.route.snapshot.queryParamMap;
    this.loadList(query.get('clinicId') ?? '', '', query.get('new') === '1');
  }

  /** Carga la lista de clínicas y deja una seleccionada. */
  private loadList(preferId = '', preferName = '', openCreate = false): void {
    this.clinicService.list().subscribe({
      next: (page) => {
        this.clinics = page.items ?? [];
        if (openCreate && this.canManage) {
          this.loading = false;
          this.startCreate();
          return;
        }
        const target =
          this.clinics.find((c) => c.clinicId === preferId) ??
          (preferName ? [...this.clinics].reverse().find((c) => c.name === preferName) : undefined) ??
          this.clinics[0];
        if (target) this.selectClinic(target.clinicId);
        else {
          this.clinic = null;
          this.selectedClinicId = '';
          this.loading = false;
        }
      },
      error: (error: HttpErrorResponse) => this.handleError(error),
    });
  }

  selectClinic(clinicId: string): void {
    this.selectedClinicId = clinicId;
    this.mode = 'view';
    this.loading = true;
    this.errorMessage = '';
    forkJoin({
      clinic: this.clinicService.get(clinicId),
      veterinarians: this.clinicService.veterinarians(clinicId),
    }).subscribe({
      next: ({ clinic, veterinarians }) => {
        this.clinic = clinic;
        this.veterinarians = this.normalizeVets(veterinarians);
        this.loading = false;
      },
      error: (error: HttpErrorResponse) => this.handleError(error),
    });
  }

  startCreate(): void {
    if (!this.canManage) return;
    this.resetForm(null);
    this.mode = 'create';
  }

  startEditing(): void {
    if (!this.clinic || !this.canManage) return;
    this.resetForm(this.clinic);
    this.mode = 'edit';
  }

  cancelForm(): void {
    this.mode = 'view';
    if (!this.clinic && this.clinics.length) this.selectClinic(this.clinics[0].clinicId);
  }

  /** Copia el horario del lunes a lunes-viernes o a toda la semana. */
  applyPreset(kind: 'weekdays' | 'all'): void {
    const first = this.schedule.at(0).getRawValue();
    this.schedule.controls.forEach((group, i) => {
      if (kind === 'all' || i < 5) group.setValue({ ...first, open: true });
    });
  }

  save(): void {
    if (this.profileForm.invalid || this.saving) {
      this.profileForm.markAllAsTouched();
      return;
    }
    const raw = this.profileForm.getRawValue();
    const open = raw.schedule.map((s, i) => ({ ...s, day: ORDER[i] })).filter((s) => s.open);
    if (open.some((s) => !s.openTime || !s.closeTime || s.openTime >= s.closeTime)) {
      this.scheduleError = 'En cada día abierto, la hora de cierre debe ser posterior a la de apertura.';
      return;
    }
    const badBreak = open.find(
      (s) =>
        s.breakOn &&
        (!s.breakStart || !s.breakEnd || s.breakStart >= s.breakEnd || s.breakStart <= s.openTime || s.breakEnd >= s.closeTime),
    );
    if (badBreak) {
      this.scheduleError = `El refrigerio del ${LABELS[ORDER.indexOf(badBreak.day)].toLowerCase()} debe tener inicio antes del fin y estar dentro del horario de atención.`;
      return;
    }
    this.scheduleError = '';
    const t = (v: string) => `${v.slice(0, 5)}:00`;
    const openingHours = open.flatMap((s) =>
      s.breakOn
        ? [
            { dayOfWeek: s.day, openTime: t(s.openTime), closeTime: t(s.breakStart) },
            { dayOfWeek: s.day, openTime: t(s.breakEnd), closeTime: t(s.closeTime) },
          ]
        : [{ dayOfWeek: s.day, openTime: t(s.openTime), closeTime: t(s.closeTime) }],
    );
    const payload: UpdateClinicProfile = {
      name: raw.name.trim(),
      address: raw.address.trim(),
      phone: raw.phone.trim() || null,
      contactEmail: raw.contactEmail.trim() || null,
      openingHours,
    };
    this.saving = true;
    if (this.mode === 'create') {
      this.clinicService.create(payload).subscribe({
        next: (created) => {
          this.saving = false;
          this.toast('Clínica creada correctamente.');
          this.loadList((created as { clinicId?: string } | null)?.clinicId ?? '', payload.name);
        },
        error: (error: HttpErrorResponse) => {
          this.saving = false;
          this.notifyError(error);
        },
      });
      return;
    }
    const id = this.clinic?.clinicId;
    if (!id) return;
    this.clinicService.update(id, payload).subscribe({
      next: () => {
        this.saving = false;
        this.toast('Clínica actualizada correctamente.');
        this.loadList(id);
      },
      error: (error: HttpErrorResponse) => {
        this.saving = false;
        this.notifyError(error);
      },
    });
  }

  linkVeterinarian(): void {
    if (!this.clinic || this.veterinarianForm.invalid || this.linking) {
      this.veterinarianForm.markAllAsTouched();
      return;
    }
    this.linking = true;
    const veterinarianId = this.veterinarianForm.controls.veterinarianId.value.trim();
    this.clinicService.linkVeterinarian(this.clinic.clinicId, veterinarianId).subscribe({
      next: () => {
        this.linking = false;
        this.veterinarianForm.reset();
        this.toast('Veterinario vinculado correctamente.');
        this.clinicService.veterinarians(this.clinic!.clinicId).subscribe({
          next: (list) => (this.veterinarians = this.normalizeVets(list)),
          error: (error: HttpErrorResponse) => this.notifyError(error),
        });
      },
      error: (error: HttpErrorResponse) => {
        this.linking = false;
        this.notifyError(error);
      },
    });
  }

  vetName(vet: ClinicVeterinarian, index: number): string {
    const named = vet.fullName || vet.name;
    if (named) return named;
    const token = this.auth.accessToken;
    return vet.veterinarianId === userSub(token) ? userDisplayName(token) || 'Yo' : `Veterinario ${index + 1}`;
  }

  shortId(id: string): string {
    return id.length > 14 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
  }

  copyId(id: string): void {
    try {
      void navigator.clipboard.writeText(id).then(() => this.toast('UUID copiado.'));
    } catch {
      this.toast(id);
    }
  }

  hhmm(value: string): string {
    return (value ?? '').slice(0, 5);
  }

  private normalizeVets(raw: unknown): ClinicVeterinarian[] {
    const list = Array.isArray(raw) ? raw : ((raw as { veterinarians?: unknown[] } | null)?.veterinarians ?? []);
    return list as ClinicVeterinarian[];
  }

  private resetForm(clinic: ClinicProfile | null): void {
    this.scheduleError = '';
    this.profileForm.patchValue({
      name: clinic?.name ?? '',
      address: clinic?.address ?? '',
      phone: clinic?.phone ?? '',
      contactEmail: clinic?.contactEmail ?? '',
    });
    this.profileForm.markAsUntouched();
    this.schedule.clear();
    ORDER.forEach((day, i) => {
      const ranges = dayRanges(clinic?.openingHours, day);
      const rest = dayBreaks(clinic?.openingHours, day)[0];
      this.schedule.push(
        this.fb.nonNullable.group({
          open: [clinic ? ranges.length > 0 : i < 5],
          openTime: [ranges.length ? ranges[0].open : '08:00'],
          closeTime: [ranges.length ? ranges[ranges.length - 1].close : '18:00'],
          breakOn: [!!rest],
          breakStart: [rest?.start ?? '13:00'],
          breakEnd: [rest?.end ?? '14:00'],
        }),
      );
    });
  }

  private toast(message: string): void {
    this.snackBar.open(message, 'Cerrar', { duration: 3500, panelClass: 'success-snackbar' });
  }

  private handleError(error: HttpErrorResponse): void {
    this.loading = false;
    this.errorMessage = this.errorText(error);
  }

  private notifyError(error: HttpErrorResponse): void {
    this.snackBar.open(this.errorText(error), 'Cerrar', { duration: 5000, panelClass: 'error-snackbar' });
  }

  private errorText(error: HttpErrorResponse): string {
    if (error.status === 403) return 'No tienes permiso para gestionar esta clínica.';
    if (error.status === 404) return 'La clínica o el veterinario solicitado no existe.';
    if (error.status === 409) return 'Ese veterinario ya está vinculado a la clínica.';
    if (error.status === 400) return 'Revisa los datos ingresados (UUID, horarios o campos obligatorios).';
    return typeof error.error?.message === 'string' ? error.error.message : 'No fue posible completar la operación con la clínica.';
  }
}
