import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SessioneUtente, controllaDestinazione } from '../SessioneUtente';

export const authGuard: CanActivateFn = async (_route, state) => {
  const sessione = inject(SessioneUtente);
  const router = inject(Router);
  const utente = await sessione.caricaSessione();
  if (utente) return true;
  const returnUrl = controllaDestinazione(state.url, '');
  return router.createUrlTree(['/accedi'], returnUrl ? { queryParams: { returnUrl } } : undefined);
};

export const guestGuard: CanActivateFn = async () => {
  const sessione = inject(SessioneUtente);
  const router = inject(Router);
  const utente = await sessione.caricaSessione();
  return utente ? router.createUrlTree(['/profilo']) : true;
};
