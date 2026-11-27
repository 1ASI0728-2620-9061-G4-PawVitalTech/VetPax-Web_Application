import { CommonModule } from '@angular/common';
import { Component, OnInit, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { RealtimeService } from '../core/realtime/realtime.service';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { ClinicalService } from './clinical.service';
import { PatientContextService } from '../shared/care/patient-context.service';
import { ClinicalEvolution, ClinicalRecordAttention, ClinicalRecordHistory, EvolutionEntry, PatientDetailInfo } from './clinical.models';
import { AppointmentService } from '../appointment-management/appointment.service';
import { AgendaAppointment } from '../appointment-management/appointment.models';
import { addDays, formatLong, formatShort, fromApiDate, toApiDate } from '../shared/date-es';
import { speciesEmoji, speciesLabel } from '../shared/species';
import { catchError, forkJoin, of } from 'rxjs';

interface IndicatorGroup { label: string; unit: string; entries: EvolutionEntry[]; }
type Tab = 'summary' | 'evolution' | 'history';

@Component({
  selector: 'app-clinical-patient-detail',
  standalone: true,
  imports: [CommonModule, RouterLink, MatIconModule],
  templateUrl: './patient-detail.component.html',
  styleUrl: './clinical.css',
})
export class PatientDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(ClinicalService);
  private readonly appointments = inject(AppointmentService);
  private readonly realtime = inject(RealtimeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly context = inject(PatientContextService);
  readonly speciesEmoji = speciesEmoji;
  readonly speciesLabel = speciesLabel;
  readonly formatShort = formatShort;

  petId = '';
  clinicId = '';
  name = '';
  species = '';
  lastAttentionDate = '';
  tab: Tab = 'summary';

  evolution?: ClinicalEvolution;
  indicatorGroups: IndicatorGroup[] = [];
  loadingEvolution = false;
  evolutionError = '';

  history?: ClinicalRecordHistory;
  loadingHistory = false;
  historyError = '';

  nextAppointment?: AgendaAppointment;
  sameDay: AgendaAppointment[] = [];
  nextAppointmentState: 'idle' | 'loading' | 'done' | 'error' = 'idle';
  info?: PatientDetailInfo;

  get isValidPatientId(): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(this.petId);
  }

  get latestAttention(): ClinicalRecordAttention | undefined { return this.history?.attentions?.[0]; }

  ngOnInit(): void {
    this.petId = this.route.snapshot.paramMap.get('petId') || '';
    this.clinicId = this.route.snapshot.queryParamMap.get('clinicId') || '';
    this.name = this.route.snapshot.queryParamMap.get('name') || 'Paciente';
    this.species = this.route.snapshot.queryParamMap.get('species') || '';
    this.lastAttentionDate = this.route.snapshot.queryParamMap.get('lastAttentionDate') || '';
    if (this.isValidPatientId) {
      this.context.remember([{ petId: this.petId, name: this.name, species: this.species || undefined, lastAttentionDate: this.lastAttentionDate || undefined }]);
    }
    if (this.clinicId) this.context.setClinic(this.clinicId);
    const initialTab = this.route.snapshot.queryParamMap.get('tab');
    if (initialTab === 'history' || initialTab === 'evolution') this.selectTab(initialTab);
    if (this.isValidPatientId && this.clinicId) {
      this.loadHistory();
      this.loadInfo();
      this.loadNextAppointment();
    }
    this.realtime.events$
      .pipe(
        filter(event => event.eventType === 'clinical.attention.created'),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.loadHistory();
        this.loadNextAppointment();
        if (this.evolution) this.loadEvolution();
      });
  }

  selectTab(tab: Tab): void {
    this.tab = tab;
    if (tab === 'evolution') {
      if (!this.isValidPatientId) {
        this.evolutionError = 'El identificador del paciente no es válido.';
      } else if (!this.clinicId) {
        this.evolutionError = 'Selecciona un paciente desde una clínica autorizada para consultar su evolución.';
      } else if (!this.evolution && !this.loadingEvolution) {
        this.loadEvolution();
      }
    }
  }

  loadInfo(): void {
    this.api.patientDetail(this.clinicId, this.petId).subscribe({ next: (d) => (this.info = d), error: () => undefined });
  }

  get ageText(): string {
    const b = this.info?.birthDate;
    if (!b) return 'No informada';
    const birth = new Date(b);
    if (Number.isNaN(birth.getTime())) return 'No informada';
    const now = new Date();
    let months = (now.getFullYear() - birth.getFullYear()) * 12 + now.getMonth() - birth.getMonth();
    if (now.getDate() < birth.getDate()) months--;
    if (months < 0) return 'No informada';
    const y = Math.floor(months / 12), m = months % 12;
    if (y === 0) return `${m} ${m === 1 ? 'mes' : 'meses'}`;
    return m ? `${y} ${y === 1 ? 'año' : 'años'} y ${m} ${m === 1 ? 'mes' : 'meses'}` : `${y} ${y === 1 ? 'año' : 'años'}`;
  }

  get sexText(): string {
    const s = (this.info?.sex ?? '').toLowerCase();
    return s === 'male' || s === 'macho' ? 'Macho' : s === 'female' || s === 'hembra' ? 'Hembra' : this.info?.sex || 'No informado';
  }

  get lastWeight(): string {
    for (const a of this.history?.attentions ?? []) {
      const w = a.indicators.find((i) => /peso|weight/i.test(i.name));
      if (w) return `${w.value} ${w.unit}`;
    }
    return 'Sin registro';
  }

  daysUntil(a: AgendaAppointment): string {
    const t = new Date();
    const today = new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
    const diff = Math.round((fromApiDate(a.date).getTime() - today) / 86_400_000);
    return diff <= 0 ? 'Hoy' : diff === 1 ? 'Mañana' : `En ${diff} días`;
  }

  lastEntry(group: IndicatorGroup): EvolutionEntry { return group.entries[group.entries.length - 1]; }

  dots(group: IndicatorGroup): { x: number; y: number; value: number; date: string }[] {
    const values = group.entries.map((e) => Number(e.value));
    if (!values.length) return [];
    const min = Math.min(...values), max = Math.max(...values);
    const range = max - min || 1;
    return group.entries.map((e, i) => ({
      x: 30 + (values.length === 1 ? 126 : (i * 252) / (values.length - 1)),
      y: 100 - ((values[i] - min) / range) * 60,
      value: values[i],
      date: formatShort(e.attentionDate),
    }));
  }

  dotPoints(group: IndicatorGroup): string { return this.dots(group).map((d) => `${d.x},${d.y}`).join(' '); }

  nextAppointmentDate(a: AgendaAppointment): string { return formatLong(fromApiDate(a.date)); }

loadNextAppointment(): void {
    this.nextAppointmentState = 'loading';
    const today = new Date();
    const weeks = Array.from({ length: 9 }, (_, i) => i);
    forkJoin(
      weeks.map((i) =>
        this.appointments
          .agenda(this.clinicId, toApiDate(addDays(today, i * 7)), toApiDate(addDays(today, i * 7 + 6)))
          .pipe(catchError(() => of(null))),
      ),
    ).subscribe((results) => {
      if (results.every((r) => r === null)) {
        this.nextAppointmentState = 'error';
        return;
      }
      const now = `${toApiDate(today)} ${String(today.getHours()).padStart(2, '0')}:${String(today.getMinutes()).padStart(2, '0')}`;
      const mine = results
        .flatMap((r) => r?.appointments ?? [])
        .filter((a) => a.petId === this.petId && a.status.toLowerCase() === 'pending' && `${a.date} ${a.startTime.slice(0, 5)}` >= now)
        .sort((x, y) => `${x.date} ${x.startTime}`.localeCompare(`${y.date} ${y.startTime}`));
      const firstDate = mine[0]?.date;
      const merged: AgendaAppointment[] = [];
      for (const a of mine.filter((x) => x.date === firstDate)) {
        const last = merged[merged.length - 1];
        if (last && last.reason === a.reason && last.veterinarianId === a.veterinarianId && last.endTime.slice(0, 5) === a.startTime.slice(0, 5)) {
          merged[merged.length - 1] = { ...last, endTime: a.endTime };
        } else {
          merged.push({ ...a });
        }
      }
      this.nextAppointment = merged[0];
      this.sameDay = merged.slice(1);
      this.nextAppointmentState = 'done';
    });
  }

  loadHistory(): void {
    if (!this.isValidPatientId || !this.clinicId) {
      this.historyError = 'Abre este paciente desde una clínica autorizada para consultar su historial.';
      return;
    }
    this.loadingHistory = true;
    this.historyError = '';
    this.api.clinicalRecords(this.petId, this.clinicId).subscribe({
      next: data => {
        const attentions = [...(data.attentions || [])].sort(
          (a, b) => new Date(b.attentionDate).getTime() - new Date(a.attentionDate).getTime(),
        );
        this.history = { ...data, attentions };
        this.loadingHistory = false;
      },
      error: (err: {status?: number}) => {
        this.loadingHistory = false;
        this.historyError = err.status === 403
          ? 'No tienes autorización para consultar el historial de esta mascota.'
          : err.status === 404 ? 'No se encontró el historial de este paciente.'
          : 'No se pudo consultar el historial clínico.';
      },
    });
  }

  loadEvolution(): void {
    if (!this.clinicId) {
      this.evolutionError = 'Abre este paciente desde una clínica para consultar su evolución.';
      return;
    }
    this.loadingEvolution = true;
    this.evolutionError = '';
    this.api.evolution(this.petId, this.clinicId).subscribe({
      next: data => {
        this.evolution = data;
        const groups = new Map<string, IndicatorGroup>();
        for (const entry of data.entries || []) {
          const key = `${entry.indicatorName}\u0000${entry.unit}`;
          if (!groups.has(key)) groups.set(key, {label: entry.indicatorName, unit: entry.unit, entries: []});
          groups.get(key)!.entries.push(entry);
        }
        this.indicatorGroups = [...groups.values()].map(group => ({
          ...group,
          entries: group.entries.sort((a, b) => new Date(a.attentionDate).getTime() - new Date(b.attentionDate).getTime()),
        }));
        this.loadingEvolution = false;
      },
      error: (err: {status?: number}) => {
        this.loadingEvolution = false;
        this.evolutionError = err.status === 403
          ? 'No tienes autorización para consultar la evolución de esta mascota.'
          : err.status === 404 ? 'No se encontró el paciente o su evolución.'
          : 'No se pudo consultar la evolución clínica.';
      },
    });
  }

  /** SVG coordinates are calculated from actual measurements, never generated as fake data. */
  points(group: IndicatorGroup): string {
    const values = group.entries.map(e => Number(e.value));
    if (!values.length) return '';
    const min = Math.min(...values), max = Math.max(...values);
    const range = max - min || 1;
    return values.map((v, i) => `${16 + (values.length === 1 ? 50 : i * 280 / (values.length - 1))},${108 - ((v - min) / range) * 80}`).join(' ');
  }
}