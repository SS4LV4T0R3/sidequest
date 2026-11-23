import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthStateService, sanitizeReturnUrl } from '../auth-state.service';
import { FeedbackService } from '../feedback.service';

export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthStateService);
  const router = inject(Router);
  const user = await auth.ensureSessionLoaded();
  if (user) return true;
  const returnUrl = sanitizeReturnUrl(state.url, '');
  return router.createUrlTree(['/accedi'], returnUrl ? { queryParams: { returnUrl } } : undefined);
};

export const adminGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthStateService);
  const router = inject(Router);
  const feedback = inject(FeedbackService);
  const user = await auth.ensureSessionLoaded();
  if (!user) {
    const returnUrl = sanitizeReturnUrl(state.url, '');
    return router.createUrlTree(['/accedi'], returnUrl ? { queryParams: { returnUrl } } : undefined);
  }
  if (user.role !== 'ADMIN') {
    feedback.showError('Operazione riservata agli amministratori.');
    return router.createUrlTree(['/missioni']);
  }
  return true;
};

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthStateService);
  const router = inject(Router);
  const user = await auth.ensureSessionLoaded();
  return user ? router.createUrlTree(['/profilo']) : true;
};
