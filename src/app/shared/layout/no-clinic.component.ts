import { Component, OnInit, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../auth/auth.service';
import { ClinicContextService } from '../clinic-context.service';
import { userDisplayName, userEmail, userSub } from '../user-claims';

@Component({
  selector: 'app-no-clinic',
  standalone: true,
  imports: [MatIconModule, MatSnackBarModule, RouterLink],
  template: `
    <section class="nc">
      <div class="nc-card">
        <span class="nc-ico"><mat-icon aria-hidden="true">domain_disabled</mat-icon></span>
        <h1>Aún no tienes una clínica asignada</h1>
        <p class="nc-lead">
          Tu cuenta ya está activa, pero ningún administrador te ha vinculado a una clínica. Mientras tanto no
          puedes ver pacientes, agenda ni tratamientos.
        </p>

        <div class="nc-box">
          <h2>Qué hacer</h2>
          <ol>
            <li>Envía tu identificador al administrador de tu clínica.</li>
            <li>Él te vinculará desde <strong>Clínica → Veterinarios</strong>.</li>
            <li>Cuando te vincule, pulsa “Comprobar de nuevo”.</li>
          </ol>
        </div>

        <dl class="nc-data">
          @if (name) { <div><dt>Nombre</dt><dd>{{ name }}</dd></div> }
          @if (email) { <div><dt>Correo</dt><dd>{{ email }}</dd></div> }
          <div>
            <dt>Tu identificador (UUID)</dt>
            <dd class="mono">{{ id }}
              <button type="button" class="nc-copy" (click)="copy()" aria-label="Copiar identificador">
                <mat-icon aria-hidden="true">content_copy</mat-icon> Copiar
              </button>
            </dd>
          </div>
        </dl>

        <div class="nc-actions">
          <button type="button" class="nc-btn teal" (click)="recheck()" [disabled]="checking()">
            <mat-icon aria-hidden="true">refresh</mat-icon> {{ checking() ? 'Comprobando…' : 'Comprobar de nuevo' }}
          </button>
          <a class="nc-btn" routerLink="/settings"><mat-icon aria-hidden="true">settings</mat-icon> Ajustes</a>
          <button type="button" class="nc-btn" (click)="logout()"><mat-icon aria-hidden="true">logout</mat-icon> Salir</button>
        </div>
        @if (message()) { <p class="nc-msg" role="status">{{ message() }}</p> }
      </div>
    </section>
  `,
  styles: `
    .nc { display: grid; place-items: start center; padding: 32px 16px; }
    .nc-card { width: min(640px, 100%); background: #fff; border: 1px solid #e3eaf5; border-radius: 22px; padding: 32px; box-shadow: 0 10px 30px rgba(24, 44, 90, .06); }
    .nc-ico { display: inline-grid; place-items: center; width: 56px; height: 56px; border-radius: 16px; background: #e8f7f4; color: #0f8f7e; }
    .nc-ico mat-icon { width: 30px; height: 30px; font-size: 30px; }
    h1 { margin: 16px 0 8px; font-size: 24px; color: #1b2a4a; }
    .nc-lead { margin: 0 0 20px; color: #5b6b86; line-height: 1.5; }
    .nc-box { background: #f3f7fe; border-radius: 16px; padding: 16px 20px; margin-bottom: 20px; }
    .nc-box h2 { margin: 0 0 8px; font-size: 15px; color: #1b2a4a; }
    .nc-box ol { margin: 0; padding-left: 20px; color: #3d4c6a; line-height: 1.7; font-size: 14px; }
    .nc-data { margin: 0 0 24px; display: grid; gap: 12px; }
    .nc-data div { display: grid; gap: 2px; }
    .nc-data dt { font-size: 12px; font-weight: 700; color: #7b8aa5; text-transform: uppercase; letter-spacing: .04em; }
    .nc-data dd { margin: 0; color: #1b2a4a; font-size: 14px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .mono { font-family: ui-monospace, Consolas, monospace; font-size: 13px !important; word-break: break-all; }
    .nc-copy { display: inline-flex; align-items: center; gap: 4px; border: 1px solid #d5deee; background: #fff; border-radius: 999px; padding: 4px 12px; font-size: 12px; font-weight: 600; color: #0f8f7e; cursor: pointer; }
    .nc-copy mat-icon { width: 16px; height: 16px; font-size: 16px; }
    .nc-actions { display: flex; flex-wrap: wrap; gap: 10px; }
    .nc-btn { display: inline-flex; align-items: center; gap: 6px; border: 1px solid #d5deee; background: #fff; color: #1b2a4a; border-radius: 12px; padding: 10px 16px; font: inherit; font-weight: 600; font-size: 14px; cursor: pointer; text-decoration: none; }
    .nc-btn.teal { background: #0f8f7e; border-color: #0f8f7e; color: #fff; }
    .nc-btn:disabled { opacity: .6; cursor: default; }
    .nc-msg { margin: 14px 0 0; color: #5b6b86; font-size: 13px; }
  `,
})
export class NoClinicComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  private readonly context = inject(ClinicContextService);

  protected readonly name = userDisplayName(this.auth.accessToken);
  protected readonly email = userEmail(this.auth.accessToken);
  protected readonly id = userSub(this.auth.accessToken);
  protected readonly checking = signal(false);
  protected readonly message = signal('');

  ngOnInit(): void {
    this.context.clinics().subscribe({
      next: (clinics) => {
        if (clinics.length) void this.router.navigateByUrl('/dashboard');
      },
      error: () => undefined,
    });
  }

  protected copy(): void {
    try {
      void navigator.clipboard.writeText(this.id).then(() => this.snack.open('Identificador copiado.', 'Cerrar', { duration: 2500 }));
    } catch {
      this.snack.open(this.id, 'Cerrar', { duration: 6000 });
    }
  }

  protected recheck(): void {
    this.checking.set(true);
    this.message.set('');
    // Se recarga para descartar la lista de clínicas guardada en memoria.
    window.location.assign('/dashboard');
  }

  protected logout(): void {
    this.auth.logout();
  }
}
