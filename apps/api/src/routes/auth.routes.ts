import { Router } from 'express';
import { authController } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = Router();

router.get('/me', requireAuth, authController.getMe);
router.get('/google', authController.initiateGoogleAuth);
router.get('/google/callback', authController.handleGoogleCallback);
router.get('/google/status', authController.getGoogleStatus);
router.post('/google/config', authController.saveGoogleConfig);
router.post('/login', authController.login);
router.post('/register', authController.register);
router.post('/quick-login', authController.quickLogin);
router.post('/logout', authController.logout);

export default router;
