import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './guards/authGuards';
import { PaginaAccesso } from './pages/PaginaAccesso';
import { PaginaMieMissioni } from './pages/PaginaMieMissioni';
import { PaginaNonTrovata } from './pages/PaginaNonTrovata';
import { PaginaProfilo } from './pages/PaginaProfilo';
import { PaginaDettaglio } from './pages/PaginaDettaglio';
import { ModuloMissione } from './pages/ModuloMissione';
import { PaginaMissioni } from './pages/PaginaMissioni';
import { PaginaRegistrazione } from './pages/PaginaRegistrazione';

export const routes: Routes = [
  { path: '', redirectTo: 'missioni', pathMatch: 'full' },
  { path: 'missioni', component: PaginaMissioni, title: 'Missioni' },
  { path: 'missioni/nuova', component: ModuloMissione, title: 'Nuova missione', canActivate: [authGuard] },
  { path: 'missioni/mie', component: PaginaMieMissioni, title: 'Le mie missioni', canActivate: [authGuard] },
  { path: 'missioni/:id/modifica', component: ModuloMissione, title: 'Modifica missione', canActivate: [authGuard] },
  { path: 'missioni/:id', component: PaginaDettaglio, title: 'Dettagli missione' },
  { path: 'accedi', component: PaginaAccesso, title: 'Accedi', canActivate: [guestGuard] },
  { path: 'registrati', component: PaginaRegistrazione, title: 'Registrati', canActivate: [guestGuard] },
  { path: 'profilo', component: PaginaProfilo, title: 'Profilo', canActivate: [authGuard] },
  { path: 'admin/utenti', redirectTo: 'profilo', pathMatch: 'full' },
  { path: '**', component: PaginaNonTrovata, title: 'Pagina non trovata' }
];
