import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { ClinicContextService } from './clinic-context.service';

/** Veterinarios sin clínica asignada solo ven la página "sin clínica". Los administradores no se bloquean. */
export const clinicGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.hasRole('clinic_administrator') || !auth.hasRole('veterinarian')) return true;
  return inject(ClinicContextService)
    .clinics()
    .pipe(
      map((clinics) => (clinics.length ? true : router.createUrlTree(['/no-clinic']))),
      catchError(() => of(true)),
    );
};
