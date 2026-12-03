import { Component, HostListener, OnDestroy, signal, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../auth/auth.service';
import { ClinicContextService } from '../clinic-context.service';
import { ClinicService } from '../../clinic-management/clinic.service';
import { OpeningHours } from '../../clinic-management/clinic.models';
import { userDisplayName } from '../user-claims';
import { RealtimeService } from '../../core/realtime/realtime.service';

interface NavigationItem {
  label: string;
  path: string;
  icon: string;
  roles: readonly string[];
}

function isOpenNow(hours: OpeningHours[] | null | undefined): boolean | null {
  if (!hours?.length) return null;
  const now = new Date();
  const minutes = now.getHours() * 60 + now.getMinutes();
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const isToday = (h: OpeningHours) => {
    const d = h.dayOfWeek as number | string;
    return typeof d === 'string' ? d === names[now.getDay()] : d === now.getDay();
  };
  return hours.some((h) => isToday(h) && minutes >= toMin(h.openTime) && minutes < toMin(h.closeTime));
}

@Component({
  selector: 'app-authenticated-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatIconModule],
  templateUrl: './authenticated-layout.component.html',
  styleUrl: './authenticated-layout.component.css',
})
export class AuthenticatedLayoutComponent implements OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly clinicContext = inject(ClinicContextService);
  private readonly clinicService = inject(ClinicService);
  private readonly realtime = inject(RealtimeService);
  protected readonly clinicOpen = signal<boolean | null>(null);
  protected readonly clinicName = signal('');
  /** false solo cuando un veterinario no tiene clínica: se ocultan las secciones clínicas. */
  protected readonly hasClinic = signal(true);
  protected readonly userName = userDisplayName(this.auth.accessToken);

  constructor() {
    this.realtime.connect();
    if (this.auth.hasRole('veterinarian') || this.auth.hasRole('clinic_administrator')) {
      this.clinicContext.clinics().subscribe({
        next: (clinics) => {
          this.clinicName.set(clinics[0]?.name ?? '');
          if (!clinics.length && !this.auth.hasRole('clinic_administrator')) this.hasClinic.set(false);
          if (clinics[0]) {
            this.clinicService.get(clinics[0].clinicId).subscribe({
              next: (clinic) => this.clinicOpen.set(isOpenNow(clinic.openingHours)),
              error: () => undefined,
            });
          }
        }, error: () => undefined,
      });
    }
  }

  ngOnDestroy(): void {
    this.realtime.disconnect();
  }

  protected get canSearch(): boolean {
    return this.auth.hasRole('veterinarian') && this.hasClinic();
  }

  protected get navItems(): NavigationItem[] {
    return this.hasClinic() ? this.visibleNavigation : [];
  }

  protected search(value: string): void {
    const q = value.trim();
    void this.router.navigate(['/patients'], { queryParams: q ? { q } : {} });
  }

  protected readonly collapsed = signal(
    typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches,
  );

  private readonly navigation: NavigationItem[] = [
    { label: 'Pacientes', path: '/patients', icon: 'pets', roles: ['veterinarian'] },
    { label: 'Agenda', path: '/agenda', icon: 'calendar_month', roles: ['veterinarian'] },
    { label: 'Clínica', path: '/clinic', icon: 'add_box', roles: ['veterinarian', 'clinic_administrator'] },
  ];

  protected readonly visibleNavigation = this.navigation.filter((item) =>
    item.roles.some((role) => this.auth.hasRole(role)),
  );

  protected get roleLabel(): string {
    if (this.auth.hasRole('clinic_administrator')) return 'Administrador de clínica';
    if (this.auth.hasRole('veterinarian')) return 'Médico Veterinario';
    if (this.auth.hasRole('owner')) return 'Propietario';
    return 'Usuario';
  }

  protected get roleInitial(): string {
    return (this.userName || this.roleLabel).charAt(0).toUpperCase();
  }

  @HostListener('window:keydown', ['$event'])
  protected onKey(e: KeyboardEvent): void {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      document.querySelector<HTMLInputElement>('.topbar-search input')?.focus();
    }
  }

  protected toggleSidebar(): void {
    this.collapsed.update((value) => !value);
  }

  protected logout(): void {
    this.auth.logout();
  }
}