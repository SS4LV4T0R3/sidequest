import { Router } from 'express';
import { MissioniController } from '../controllers/MissioniController';
import { controllaRichiesta } from '../middleware/richiesteApi';
import { leggiUtente, richiediUtente } from '../middleware/autenticazione';
import { gestisciRichiesta } from '../middleware/errori';
import { AccountService } from '../services/AccountService';
import { MissioniService } from '../services/MissioniService';

const accountService = new AccountService();
const missioniService = new MissioniService();
const controller = new MissioniController(missioniService);
const autenticato = richiediUtente(accountService);
const utenteFacoltativo = leggiUtente(accountService);

export const missioniRouter = Router();

missioniRouter.use(controllaRichiesta);

missioniRouter.get('/', gestisciRichiesta(controller.elencaPubbliche));
missioniRouter.get('/mine', autenticato, gestisciRichiesta(controller.elencaMie));
missioniRouter.get('/:id', utenteFacoltativo, gestisciRichiesta(controller.dettaglio));
missioniRouter.post('/', autenticato, gestisciRichiesta(controller.crea));
missioniRouter.patch('/:id', autenticato, gestisciRichiesta(controller.aggiorna));
missioniRouter.post('/:id/accept', autenticato, gestisciRichiesta(controller.accetta));
missioniRouter.post('/:id/publish', autenticato, gestisciRichiesta(controller.pubblica));
missioniRouter.post('/:id/archive', autenticato, gestisciRichiesta(controller.archivia));
