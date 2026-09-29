import { Router, Request, Response, NextFunction } from 'express';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { getEmailQueue } from '../queues/email.queue.js';
import { config } from '../config/index.js';

const router = Router();

// Basic authentication protection for admin queue dashboard
function adminAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Basic ')) {
    res.setHeader('WWW-Authenticate', 'Basic realm="Bull Board Admin"');
    res.status(401).send('Authentication required');
    return;
  }

  const credentials = Buffer.from(authHeader.split(' ')[1], 'base64').toString('utf8');
  const [username, password] = credentials.split(':');

  if (username === config.BULL_BOARD_USER && password === config.BULL_BOARD_PASSWORD) {
    next();
  } else {
    res.setHeader('WWW-Authenticate', 'Basic realm="Bull Board Admin"');
    res.status(401).send('Invalid admin credentials');
  }
}

const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath('/admin/queues');

createBullBoard({
  queues: [new BullMQAdapter(getEmailQueue())],
  serverAdapter,
});

router.use('/admin/queues', adminAuth, serverAdapter.getRouter());

export default router;
