import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { finalize } from 'rxjs';
import { ClinicalService } from './clinical.service';
import { ClinicItem, Patient, clinicId, patientId } from './clinical.models';
import { formatShort } from '../shared/date-es';
import { SpeciesGroup, speciesEmoji, speciesGroup, speciesLabel } from '../shared/species';

@Component({
  selector: 'app-clinical-patients',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, MatIconModule],
  templateUrl: './patients.component.html',
  styleUrl: './clinical.css',
})
export class PatientsComponent implements OnInit {
  private readonly api = inject(ClinicalService);
  private readonly route = inject(ActivatedRoute);
  readonly clinicId = clinicId;
  readonly patientId = patientId;
  readonly speciesEmoji = speciesEmoji;
  readonly speciesLabel = speciesLabel;
  readonly formatShort = formatShort;
  clinics: ClinicItem[] = [];
  selectedClinic = '';
  search = '';
  speciesFilter: 'all' | SpeciesGroup = 'all';
  period: 'all' | '7d' | '30d' = 'all';
  geriatricOnly = false;
  showHidden = false;
  hiddenIds = new Set<string>();
  view: 'list' | 'grid' = 'list';
  patients: Patient[] = [];
  loadingClinics = false;
  loading = false;
  error = '';
  clinicError = '';

  get filtered(): Patient[] {
    const query = this.search.trim().toLocaleLowerCase();
    const limit = this.period === 'all' ? 0 : Date.now() - (this.period === '7d' ? 7 : 30) * 86_400_000;
    return this.patients.filter((p) => {
      if (!this.showHidden && this.isHidden(p)) return false;
      if (query && ![p.name, p.species, p.breed, p.tutorName].some((v) => (v || '').toLocaleLowerCase().includes(query))) return false;
      if (this.speciesFilter !== 'all' && speciesGroup(p.species) !== this.speciesFilter) return false;
      if (this.geriatricOnly && !this.isGeriatric(p)) return false;
      if (limit) return !!p.lastAttentionDate && new Date(p.lastAttentionDate).getTime() >= limit;
      return true;
    });
  }

  pageIndex = 0;
  readonly pageSize = 5;
  get totalPages(): number { return Math.max(1, Math.ceil(this.filtered.length / this.pageSize)); }
  get currentPage(): number { return Math.min(this.pageIndex, this.totalPages - 1); }
  get paged(): Patient[] { const s = this.currentPage * this.pageSize; return this.filtered.slice(s, s + this.pageSize); }
  get rangeFrom(): number { return this.filtered.length ? this.currentPage * this.pageSize + 1 : 0; }
  get rangeTo(): number { return Math.min(this.filtered.length, (this.currentPage + 1) * this.pageSize); }
  get pageNumbers(): number[] {
    const total = this.totalPages;
    const start = Math.max(0, Math.min(this.currentPage - 2, total - 5));
    return Array.from({ length: Math.min(5, total) }, (_, i) => start + i);
  }
  setPage(i: number): void { this.pageIndex = Math.max(0, Math.min(i, this.totalPages - 1)); }

  private ageMonths(p: Patient): number | null {
    if (!p.birthDate) return null;
    const born = new Date(p.birthDate);
    if (Number.isNaN(born.getTime())) return null;
    const now = new Date();
    let months = (now.getFullYear() - born.getFullYear()) * 12 + now.getMonth() - born.getMonth();
    if (now.getDate() < born.getDate()) months--;
    return months < 0 ? null : months;
  }

  ageText(p: Patient): string {
    const months = this.ageMonths(p);
    if (months === null) return '';
    const years = Math.floor(months / 12);
    if (years === 0) return months === 1 ? '1 mes' : `${months} meses`;
    return years === 1 ? '1 año' : `${years} años`;
  }

  isGeriatric(p: Patient): boolean {
    const months = this.ageMonths(p);
    return months !== null && months >= 120;
  }

  sexText(p: Patient): string {
    const value = (p.sex ?? '').trim();
    if (/^(male|macho|m)$/i.test(value)) return 'Macho';
    if (/^(female|hembra|f)$/i.test(value)) return 'Hembra';
    return '';
  }

  meta(p: Patient): string {
    return [p.breed, this.ageText(p), this.sexText(p)].filter(Boolean).join(' • ') || speciesLabel(p.species);
  }

  /** Pacientes que no están ocultos: base de los contadores. */
  get active(): Patient[] { return this.patients.filter((p) => !this.isHidden(p)); }
  get hiddenCount(): number { return this.patients.length - this.active.length; }
  get geriatricCount(): number { return this.active.filter((p) => this.isGeriatric(p)).length; }
  get withoutAttention(): number { return this.active.filter((p) => !p.lastAttentionDate).length; }

  count(group: SpeciesGroup): number { return this.active.filter((p) => speciesGroup(p.species) === group).length; }
  percent(group: SpeciesGroup): string {
    return this.active.length ? `${((this.count(group) / this.active.length) * 100).toFixed(1)}% del total` : '—';
  }

  // --- Ocultar pacientes (se guarda en este navegador, por clínica; la API aún no tiene "deshabilitar") ---
  private get storageKey(): string { return `vetpax_hidden_patients_${this.selectedClinic}`; }

  private loadHidden(): void {
    try {
      this.hiddenIds = new Set<string>(JSON.parse(localStorage.getItem(this.storageKey) ?? '[]') as string[]);
    } catch {
      this.hiddenIds = new Set<string>();
    }
  }

  private saveHidden(): void {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify([...this.hiddenIds]));
    } catch {
      /* sin almacenamiento: el cambio dura solo hasta recargar */
    }
  }

  isHidden(p: Patient): boolean { return this.hiddenIds.has(patientId(p)); }

  hidePatient(p: Patient): void {
    this.hiddenIds = new Set(this.hiddenIds).add(patientId(p));
    this.saveHidden();
    this.pageIndex = 0;
  }

  restorePatient(p: Patient): void {
    const next = new Set(this.hiddenIds);
    next.delete(patientId(p));
    this.hiddenIds = next;
    this.saveHidden();
    if (!this.hiddenCount) this.showHidden = false;
  }

  ngOnInit(): void {
      this.route.queryParamMap.subscribe((params) => {
      this.search = params.get('q') ?? '';
      this.pageIndex = 0;
    });    this.loadClinics();
  }

  loadClinics(): void {
    this.loadingClinics = true;
    this.clinicError = '';
    this.api.clinics().pipe(finalize(() => this.loadingClinics = false)).subscribe({
      next: data => {
        this.clinics = Array.isArray(data.items) ? data.items.filter(c => !!clinicId(c)) : [];
        if (!this.clinics.some(c => clinicId(c) === this.selectedClinic)) {
          this.selectedClinic = this.clinics.length ? clinicId(this.clinics[0]) : '';
        }
        if (this.selectedClinic) this.loadPatients();
        else this.patients = [];
      },
      error: err => { this.clinics = []; this.patients = []; this.clinicError = this.message(err); },
    });
  }

  loadPatients(): void {
    if (!this.selectedClinic) { this.patients = []; return; }
    this.loading = true;
    this.error = '';
    this.patients = [];
    this.loadHidden();
    this.api.patients(this.selectedClinic).pipe(finalize(() => this.loading = false)).subscribe({
      next: result => {
        this.patients = Array.isArray(result.patients) ? result.patients : [];
      },
      error: err => { this.error = this.message(err); },
    });
  }

  query(patient: Patient): Record<string, string> {
    return {
      clinicId: this.selectedClinic, name: patient.name, species: patient.species ?? '',
      lastAttentionDate: patient.lastAttentionDate ?? '',
    };
  }

  private message(err: { status?: number }): string {
    if (err.status === 401) return 'La sesión ha expirado. Inicia sesión nuevamente.';
    if (err.status === 403) return 'Tu usuario no tiene acceso a los pacientes de esta clínica.';
    if (err.status === 404) return 'La clínica seleccionada no existe.';
    return 'No se pudieron cargar los datos. Comprueba la conexión con la API.';
  }
}
