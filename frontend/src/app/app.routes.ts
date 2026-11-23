import { Routes } from '@angular/router';
import { adminGuard, authGuard, guestGuard } from './guards/auth.guards';
import { AdminUsersPage } from './pages/admin-users.page';
import { LoginPage } from './pages/login.page';
import { MyQuestsPage } from './pages/my-quests.page';
import { NotFoundPage } from './pages/not-found.page';
import { ProfilePage } from './pages/profile.page';
import { QuestDetailPage } from './pages/quest-detail.page';
import { QuestFormPage } from './pages/quest-form.page';
import { QuestsListPage } from './pages/quests-list.page';
import { RegisterPage } from './pages/register.page';

export const routes: Routes = [
  { path: '', redirectTo: 'missioni', pathMatch: 'full' },
  { path: 'missioni', component: QuestsListPage },
  { path: 'missioni/nuova', component: QuestFormPage, canActivate: [authGuard] },
  { path: 'missioni/mie', component: MyQuestsPage, canActivate: [authGuard] },
  { path: 'missioni/:id/modifica', component: QuestFormPage, canActivate: [authGuard] },
  { path: 'missioni/:id', component: QuestDetailPage },
  { path: 'accedi', component: LoginPage, canActivate: [guestGuard] },
  { path: 'registrati', component: RegisterPage, canActivate: [guestGuard] },
  { path: 'profilo', component: ProfilePage, canActivate: [authGuard] },
  { path: 'admin/utenti', component: AdminUsersPage, canActivate: [adminGuard] },
  { path: '**', component: NotFoundPage }
];
