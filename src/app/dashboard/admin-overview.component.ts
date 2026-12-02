import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { ClinicDirectoryItem } from '../clinic-management/clinic.models';
import { ClinicService } from '../clinic-management/clinic.service';
import { userDisplayName } from '../shared/user-claims';

interface ClinicRow {
  clinic: ClinicDirectoryItem;
  vets: number;
  days: number;
}

@Component({
  selector: 'app-admin-overview',
  standalone: true,
  imports: [CommonModule, RouterLink, MatIconModule],
  styles: `
    :host { display: block; font-family: Inter, system-ui, sans-serif; color: #0f2a43; }
    .ad { max-width: 1180px; margin: 0 auto; padding: 24px 28px 56px; display: grid; gap: 20px; }
    h1, h2, h3 { font-family: Nunito, Inter, sans-serif; margin: 0; }
    .card { background: #fff; border-radius: 20px; padding: 24px; box-shadow: 0 8px 26px -18px rgba(15,42,67,.35); min-width: 0; }
    .hero { display: flex; align-items: center; justify-content: space-between; gap: 24px; flex-wrap: wrap; background: linear-gradient(100deg, #fff 55%, #e2fbf5); }
    .chip { display: inline-block; padding: 5px 12px; border-radius: 999px; background: #d9f5ef; color: #0b6f66; font-size: 12px; font-weight: 800; }
    .hero h1 { font-size: 32px; font-weight: 900; margin: 10px 0 6px; }
    .hero p { margin: 0; color: #64748b; max-width: 560px; line-height: 1.5; }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; }
    .btn { display: inline-flex; align-items: center; gap: 8px; padding: 12px 20px; border-radius: 12px; font: 700 14px Inter, sans-serif; text-decoration: none; }
    .btn mat-icon { width: 20px; height: 20px; font-size: 20px; }
    .btn.teal { background: #14b8a6; color: #fff; box-shadow: 0 8px 18px -8px rgba(20,184,166,.7); }
    .btn.soft { background: #e4edfd; color: #1e40af; }
    .stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
    .stat { display: flex; align-items: center; gap: 16px; }
    .stat .ico { flex: none; display: grid; place-items: center; width: 52px; height: 52px; border-radius: 16px; background: #d9f5ef; color: #0f9488; }
    .stat .ico.blue { background: #e4edfd; color: #1d4ed8; }
    .stat .ico.warn { background: #fff1d6; color: #b45309; }
    .stat span.label { display: block; font-size: 11px; font-weight: 800; letter-spacing: .08em; color: #64748b; text-transform: uppercase; }
    .stat strong { display: block; font: 900 30px Nunito, sans-serif; line-height: 1.1; }
    .stat small { color: #64748b; font-size: 12.5px; }
    .cols { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 20px; align-items: start; }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
    .head h2 { font-size: 19px; font-weight: 800; }
    .head p { margin: 2px 0 0; color: #64748b; font-size: 13px; }
    .link { color: #1d4ed8; font-weight: 700; font-size: 13px; text-decoration: none; white-space: nowrap; }
    .row { display: flex; align-items: center; gap: 14px; padding: 14px; border-radius: 16px; background: #f3f7fe; margin-bottom: 10px; text-decoration: none; color: inherit; }
    .row:hover { background: #e9f0fd; }
    .row .ico { flex: none; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 14px; background: #14b8a6; color: #fff; }
    .row .text { flex: 1; min-width: 0; display: grid; }
    .row .text strong { font-size: 15px; }
    .row .text small { color: #64748b; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .pills { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
    .pill { padding: 4px 10px; border-radius: 999px; background: #dfe8fc; color: #1d4ed8; font-size: 12px; font-weight: 700; white-space: nowrap; }
    .pill.green { background: #c9f2e9; color: #0b6f66; }
    .pill.warn { background: #fff1d6; color: #92620a; }
    .todo { display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px; border-radius: 14px; background: #fff7e6; margin-bottom: 10px; color: #92620a; font-size: 13.5px; line-height: 1.4; }
    .todo mat-icon { flex: none; width: 20px; height: 20px; font-size: 20px; }
    .todo.ok { background: #e2fbf5; color: #0b6f66; }
    .quick { display: grid; gap: 10px; margin-top: 18px; padding-top: 18px; border-top: 1px dashed #d5deee; }
    .quick a { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 14px; border: 1px solid #e0e8f5; text-decoration: none; color: inherit; font-weight: 700; font-size: 14px; }
    .quick a:hover { border-color: #14b8a6; background: #f3fcfa; }
    .quick mat-icon { color: #0f9488; }
    .empty { color: #64748b; text-align: center; padding: 24px 0; margin: 0; }
    .alert { padding: 12px 16px; border-radius: 12px; background: #fdecec; color: #b42318; margin: 0; }
    @media (max-width: 900px) { .stats { grid-template-columns: minmax(0, 1fr); } .cols { grid-template-columns: minmax(0, 1fr); } .ad { padding: 18px 14px 40px; } }
  `,
  template: `
    <div class="ad">
      <section class="card hero">
        <div>
          <span class="chip">{{ today }}</span>
          <h1>{{ greeting }}, {{ name }}</h1>
          <p>Administra tus clínicas, sus horarios de atención y los veterinarios que trabajan en cada una.</p>
        </div>
        <div class="actions">
          <a class="btn teal" routerLink="/clinic"><mat-icon aria-hidden="true">domain</mat-icon>Gestionar clínicas</a>
          <a class="btn soft" routerLink="/clinic" [queryParams]="{ new: 1 }"><mat-icon aria-hidden="true">add</mat-icon>Nueva clínica</a>
        </div>
      </section>

      @if (error) { <p class="alert" role="alert">{{ error }}</p> }

      <section class="stats" aria-label="Resumen">
        <article class="card stat">
          <span class="ico"><mat-icon aria-hidden="true">domain</mat-icon></span>
          <div><span class="label">Clínicas</span><strong>{{ loading ? '…' : rows.length }}</strong><small>Registradas en VetPax</small></div>
        </article>
        <article class="card stat">
          <span class="ico blue"><mat-icon aria-hidden="true">medical_services</mat-icon></span>
          <div><span class="label">Veterinarios vinculados</span><strong>{{ loading ? '…' : totalVets }}</strong><small>Entre todas las clínicas</small></div>
        </article>
        <article class="card stat">
          <span class="ico warn"><mat-icon aria-hidden="true">pending_actions</mat-icon></span>
          <div><span class="label">Por completar</span><strong>{{ loading ? '…' : pending.length }}</strong><small>Sin veterinarios u horario</small></div>
        </article>
      </section>

      <div class="cols">
        <section class="card">
          <header class="head">
            <div><h2>Tus clínicas</h2><p>Entra a una para editar sus datos, horarios y equipo.</p></div>
            <a class="link" routerLink="/clinic">Ver todas →</a>
          </header>
          @for (r of rows; track r.clinic.clinicId) {
            <a class="row" routerLink="/clinic" [queryParams]="{ clinicId: r.clinic.clinicId }">
              <span class="ico"><mat-icon aria-hidden="true">local_hospital</mat-icon></span>
              <span class="text"><strong>{{ r.clinic.name }}</strong><small>{{ r.clinic.address }}</small></span>
              <span class="pills">
                <span class="pill" [class.warn]="!r.vets" [class.green]="r.vets">{{ r.vets }} {{ r.vets === 1 ? 'veterinario' : 'veterinarios' }}</span>
                <span class="pill" [class.warn]="!r.days">{{ r.days }} {{ r.days === 1 ? 'día' : 'días' }} de atención</span>
              </span>
            </a>
          } @empty {
            <p class="empty">{{ loading ? 'Cargando clínicas…' : 'Aún no hay clínicas. Crea la primera para empezar.' }}</p>
          }
        </section>

        <section class="card">
          <header class="head"><div><h2>Por revisar</h2><p>Pendientes de configuración.</p></div></header>
          @for (r of pending; track r.clinic.clinicId) {
            <div class="todo">
              <mat-icon aria-hidden="true">error_outline</mat-icon>
              <span><strong>{{ r.clinic.name }}</strong>:
                {{ !r.vets && !r.days ? 'falta vincular veterinarios y definir su horario.' : !r.vets ? 'aún no tiene veterinarios vinculados.' : 'aún no tiene horario de atención.' }}</span>
            </div>
          } @empty {
            <div class="todo ok"><mat-icon aria-hidden="true">check_circle</mat-icon><span>{{ loading ? 'Revisando…' : 'Todo en orden: todas las clínicas tienen equipo y horario.' }}</span></div>
          }
          <div class="quick">
            <a routerLink="/clinic" [queryParams]="{ new: 1 }"><mat-icon aria-hidden="true">add_business</mat-icon>Crear una clínica</a>
            <a routerLink="/clinic"><mat-icon aria-hidden="true">person_add</mat-icon>Vincular un veterinario</a>
            <a routerLink="/clinic"><mat-icon aria-hidden="true">schedule</mat-icon>Editar horarios</a>
          </div>
        </section>
      </div>
    </div>
  `,
})
export class AdminOverviewComponent implements OnInit {
  private readonly clinicService = inject(ClinicService);
  private readonly auth = inject(AuthService);

  readonly name = userDisplayName(this.auth.accessToken) || 'Administrador';
  readonly greeting = (() => {
    const h = new Date().getHours();
    return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  })();
  readonly today = (() => {
    const text = new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
    return text.charAt(0).toUpperCase() + text.slice(1);
  })();

  rows: ClinicRow[] = [];
  loading = true;
  error = '';

  get totalVets(): number {
    return this.rows.reduce((sum, r) => sum + r.vets, 0);
  }

  get pending(): ClinicRow[] {
    return this.rows.filter((r) => !r.vets || !r.days);
  }

  ngOnInit(): void {
    this.clinicService.list().subscribe({
      next: (page) => {
        const items = (page.items ?? []).slice(0, 30);
        if (!items.length) {
          this.loading = false;
          return;
        }
        forkJoin(
          items.map((clinic) =>
            forkJoin({
              profile: this.clinicService.get(clinic.clinicId).pipe(catchError(() => of(null))),
              vets: this.clinicService.veterinarians(clinic.clinicId).pipe(catchError(() => of(null))),
            }),
          ),
        ).subscribe((results) => {
          this.rows = results.map((r, i) => {
            const raw = r.vets as unknown;
            const list = Array.isArray(raw) ? raw : ((raw as { veterinarians?: unknown[] } | null)?.veterinarians ?? []);
            return { clinic: items[i], vets: list.length, days: new Set((r.profile?.openingHours ?? []).map((h) => h.dayOfWeek)).size };
          });
          this.loading = false;
        });
      },
      error: () => {
        this.loading = false;
        this.error = 'No se pudo cargar el resumen de clínicas.';
      },
    });
  }
}
