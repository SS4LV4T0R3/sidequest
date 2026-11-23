import { Router } from 'express';
import { QuestController } from '../controllers/QuestController';
import { accountRequests } from '../middleware/accountRequests';
import { optionalUser, requireUser } from '../middleware/authentication';
import { handleAsync } from '../middleware/errorHandler';
import { AccountService } from '../services/AccountService';
import { QuestService } from '../services/QuestService';

const accounts = new AccountService();
const quests = new QuestService();
const controller = new QuestController(quests);
const authenticate = requireUser(accounts);
const attachUserIfPresent = optionalUser(accounts);

export const questRouter = Router();

questRouter.use(accountRequests);

questRouter.get('/', handleAsync(controller.listPublic));
questRouter.get('/mine', authenticate, handleAsync(controller.listMine));
questRouter.get('/:id', attachUserIfPresent, handleAsync(controller.detail));
questRouter.post('/', authenticate, handleAsync(controller.create));
questRouter.patch('/:id', authenticate, handleAsync(controller.update));
questRouter.post('/:id/publish', authenticate, handleAsync(controller.publish));
questRouter.post('/:id/archive', authenticate, handleAsync(controller.archive));
