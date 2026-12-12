import { Router } from 'express';
import { HealthController } from '../controllers/HealthController';
import { gestisciRichiesta } from '../middleware/errori';

const controller = new HealthController();

export const healthRouter = Router();

healthRouter.get('/health', gestisciRichiesta(controller.check));
