import { Router } from 'express';
import { AccountController } from '../controllers/AccountController';
import { leggiUtente, richiediAmministratore, richiediUtente } from '../middleware/autenticazione';
import { gestisciRichiesta } from '../middleware/errori';
import { limiteAccessi } from '../middleware/rateLimit';
import { AccountService } from '../services/AccountService';

const accountService = new AccountService();
const controller = new AccountController(accountService);
const autenticato = richiediUtente(accountService);

export const accountRouter = Router();

accountRouter.post('/auth/register', limiteAccessi, gestisciRichiesta(controller.registra));
accountRouter.post('/auth/login', limiteAccessi, gestisciRichiesta(controller.accedi));
accountRouter.post('/auth/logout', gestisciRichiesta(controller.esci));
accountRouter.get('/auth/session', leggiUtente(accountService), gestisciRichiesta(controller.leggiProfilo));
accountRouter.get('/users/me', autenticato, gestisciRichiesta(controller.leggiProfilo));
accountRouter.patch('/users/me', autenticato, gestisciRichiesta(controller.aggiornaProfilo));
accountRouter.get('/admin/users', autenticato, richiediAmministratore, gestisciRichiesta(controller.elencaUtenti));
accountRouter.patch('/admin/users/:id/status', autenticato, richiediAmministratore, gestisciRichiesta(controller.cambiaStato));
