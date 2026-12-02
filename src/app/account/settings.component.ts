import { Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { userDisplayName, userEmail } from '../shared/user-claims';

type AccountAction = 'UPDATE_PASSWORD' | 'UPDATE_EMAIL';

@Component({
    selector: 'app-settings',
    standalone: true,
    imports: [MatIconModule],
    styles: `
    :host { display: block; font-family: Inter, system-ui, sans-serif; color: #0f2a43; }
    .st { max-width: 980px; margin: 0 auto; padding: 28px 28px 56px; display: grid; gap: 20px; }
    h1, h2 { font-family: Nunito, Inter, sans-serif; margin: 0; }
    .eyebrow { font-size: 11px; font-weight: 800; letter-spacing: .1em; color: #0f9488; }
    h1 { font-size: 32px; font-weight: 900; margin: 4px 0; }
    .lead { margin: 0; color: #64748b; font-size: 14px; }
    .card { background: #fff; border-radius: 20px; padding: 24px; box-shadow: 0 8px 26px -18px rgba(15,42,67,.35); }
    .me { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; background: linear-gradient(100deg, #fff 60%, #e2fbf5); }
    .avatar { flex: none; display: grid; place-items: center; width: 64px; height: 64px; border-radius: 50%; background: #14b8a6; color: #fff; font: 900 26px Nunito, sans-serif; }
    .me-text { flex: 1; min-width: 200px; display: grid; gap: 2px; }
    .me-text strong { font: 900 22px Nunito, sans-serif; }
    .me-text span { color: #64748b; font-size: 14px; overflow-wrap: anywhere; }
    .chip { padding: 6px 14px; border-radius: 999px; background: #dfe8fc; color: #1d4ed8; font-size: 12.5px; font-weight: 800; }
    .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; }
    .action { display: grid; gap: 14px; align-content: start; }
    .ico { display: grid; place-items: center; width: 46px; height: 46px; border-radius: 14px; background: #d9f5ef; color: #0f9488; }
    .ico.blue { background: #e4edfd; color: #1d4ed8; }
    .action h2 { font-size: 20px; font-weight: 800; }
    .action p { margin: 0; color: #64748b; font-size: 14px; line-height: 1.5; }
    .current { padding: 10px 14px; border-radius: 12px; background: #f3f7fe; font-size: 14px; font-weight: 700; overflow-wrap: anywhere; }
    .btn { justify-self: start; display: inline-flex; align-items: center; gap: 8px; padding: 12px 20px; border: 0; border-radius: 12px; background: #14b8a6; color: #fff; font: 700 14px Inter, sans-serif; cursor: pointer; box-shadow: 0 8px 18px -8px rgba(20,184,166,.7); }
    .btn:hover { background: #0fa797; }
    .btn.blue { background: #2563eb; box-shadow: 0 8px 18px -8px rgba(37,99,235,.6); }
    .btn.blue:hover { background: #1d4ed8; }
    .btn:disabled { opacity: .6; cursor: wait; }
    .btn mat-icon { width: 20px; height: 20px; font-size: 20px; }
    .note { display: flex; gap: 10px; align-items: flex-start; padding: 14px 16px; border-radius: 14px; background: #fff7e6; color: #92620a; font-size: 13.5px; line-height: 1.5; }
    .note mat-icon { flex: none; width: 20px; height: 20px; font-size: 20px; }
    .banner { display: flex; gap: 10px; align-items: center; padding: 14px 16px; border-radius: 14px; font-weight: 600; font-size: 14px; }
    .banner.ok { background: #e2fbf5; color: #0b6f66; }
    .banner.warn { background: #f1f5f9; color: #475569; }
    @media (max-width: 760px) { .grid { grid-template-columns: minmax(0, 1fr); } .st { padding: 18px 14px 40px; } }
  `,
    template: `
    <section class="st">
      <header>
        <span class="eyebrow">CONFIGURACIÓN</span>
        <h1>Ajustes de la cuenta</h1>
        <p class="lead">Administra los datos de acceso a tu cuenta de VetPax.</p>
      </header>

      @if (status === 'success') {
        <p class="banner ok" role="status"><mat-icon aria-hidden="true">check_circle</mat-icon>{{ successText }}</p>
      } @else if (status === 'cancelled') {
        <p class="banner warn" role="status"><mat-icon aria-hidden="true">info</mat-icon>Cancelaste el cambio. Tus datos siguen igual.</p>
      }

      <section class="card me">
        <span class="avatar" aria-hidden="true">{{ initial }}</span>
        <div class="me-text">
          <strong>{{ name || 'Tu cuenta' }}</strong>
          <span>{{ email || 'Correo no disponible' }}</span>
        </div>
        <span class="chip">{{ roleLabel }}</span>
      </section>

      <div class="grid">
        <article class="card action">
          <span class="ico"><mat-icon aria-hidden="true">lock</mat-icon></span>
          <h2>Contraseña</h2>
          <p>Elige una contraseña nueva para iniciar sesión. Te pediremos tu contraseña actual antes de continuar.</p>
          <button type="button" class="btn" [disabled]="busy" (click)="start('UPDATE_PASSWORD')">
            <mat-icon aria-hidden="true">key</mat-icon>Cambiar contraseña
          </button>
        </article>

        <article class="card action">
          <span class="ico blue"><mat-icon aria-hidden="true">mail</mat-icon></span>
          <h2>Correo electrónico</h2>
          <p>Es también tu usuario para iniciar sesión. Revisa bien el correo nuevo: con él entrarás la próxima vez.</p>
          <div class="current"><small style="display:block;font-weight:600;color:#64748b">Correo actual</small>{{ email || 'Correo no disponible' }}</div>
          <button type="button" class="btn blue" [disabled]="busy" (click)="start('UPDATE_EMAIL')">
            <mat-icon aria-hidden="true">alternate_email</mat-icon>Cambiar correo
          </button>
        </article>
      </div>

      <p class="note">
        <mat-icon aria-hidden="true">shield</mat-icon>
        <span>Por seguridad, el cambio se hace en la página de acceso de VetPax. Escribirás tu contraseña actual y, al terminar, volverás aquí automáticamente.</span>
      </p>
    </section>
  `,
})
export class SettingsComponent {
    private readonly auth = inject(AuthService);
    private readonly route = inject(ActivatedRoute);

    readonly name = userDisplayName(this.auth.accessToken);
    readonly email = userEmail(this.auth.accessToken);
    readonly status = this.takeStatus();
    busy = false;

    get initial(): string {
        return (this.name || this.email || 'U').charAt(0).toUpperCase();
    }

    get roleLabel(): string {
        if (this.auth.hasRole('clinic_administrator')) return 'Administrador de clínica';
        if (this.auth.hasRole('veterinarian')) return 'Médico Veterinario';
        if (this.auth.hasRole('owner')) return 'Propietario';
        return 'Usuario';
    }

    get successText(): string {
        return this.route.snapshot.queryParamMap.get('action') === 'UPDATE_EMAIL'
            ? 'Tu correo se actualizó correctamente. Úsalo la próxima vez que inicies sesión.'
            : 'Tu contraseña se actualizó correctamente.';
    }

    start(action: AccountAction): void {
        this.busy = true;
        void this.auth.startAccountAction(action, this.email).catch(() => (this.busy = false));
    }

    private takeStatus(): string {
        try {
            const value = sessionStorage.getItem('vetpax_web_account_status') ?? '';
            sessionStorage.removeItem('vetpax_web_account_status');
            return value;
        } catch {
            return '';
        }
    }
}
