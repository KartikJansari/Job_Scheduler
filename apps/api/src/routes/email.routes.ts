import { Router } from 'express';
import { emailController } from '../controllers/email.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = Router();

router.use(requireAuth);

router.get('/scheduled', emailController.getScheduled);
router.get('/sent', emailController.getSent);
router.get('/counts', emailController.getCounts);
router.get('/search', emailController.searchEmails);
router.get('/:id', emailController.getEmailById);

export default router;
