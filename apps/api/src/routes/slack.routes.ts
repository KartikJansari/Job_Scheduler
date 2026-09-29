import { Router } from 'express';
import { slackController } from '../controllers/slack.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = Router();

router.get('/connect', requireAuth, slackController.initiateConnect);
router.get('/callback', slackController.handleCallback);
router.get('/status', requireAuth, slackController.getStatus);
router.post('/disconnect', requireAuth, slackController.disconnect);

export default router;
