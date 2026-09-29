import { createApp } from '../src/app.js';
import request from 'supertest';
import { prisma } from '../src/utils/db.js';

async function verifyGoogleLogin() {
  console.log('Testing Google Auth Flow...');
  const app = createApp();

  // 1. Hit GET /api/auth/google
  const res1 = await request(app).get('/api/auth/google');
  console.log('Status:', res1.status);
  console.log('Redirect Location:', res1.header['location']);

  const location = res1.header['location'];
  const tokenMatch = location?.match(/token=([^&]+)/);
  if (!tokenMatch) {
    throw new Error('Token not found in redirect location: ' + location);
  }
  const token = tokenMatch[1];
  console.log('Obtained JWT token from Google Login');

  // 2. Hit GET /api/auth/me
  const resMe = await request(app)
    .get('/api/auth/me')
    .set('Authorization', 'Bearer ' + token);
  console.log('GET /api/auth/me status:', resMe.status);
  console.log('User:', resMe.body?.data?.user?.email, resMe.body?.data?.user?.name);

  // 3. Hit GET /api/senders
  const resSenders = await request(app)
    .get('/api/senders')
    .set('Authorization', 'Bearer ' + token);
  console.log('GET /api/senders status:', resSenders.status);
  console.log('Senders count:', resSenders.body?.data?.length);
  console.log('Sender emails:', resSenders.body?.data?.map((s: any) => s.email));

  // 4. Hit GET /api/emails/scheduled
  const resScheduled = await request(app)
    .get('/api/emails/scheduled')
    .set('Authorization', 'Bearer ' + token);
  console.log('GET /api/emails/scheduled status:', resScheduled.status);
  console.log('Scheduled count:', resScheduled.body?.data?.length);

  // 5. Hit GET /api/emails/counts
  const resCounts = await request(app)
    .get('/api/emails/counts')
    .set('Authorization', 'Bearer ' + token);
  console.log('GET /api/emails/counts status:', resCounts.status);
  console.log('Counts:', resCounts.body?.data);

  if (resSenders.body?.data?.length > 0 && resMe.body?.data?.user?.email === 'oliver.brown@domain.io') {
    console.log('🎉 GOOGLE LOGIN VERIFICATION: 100% SUCCESSFUL!');
  } else {
    throw new Error('Verification failed: senders or user mismatch');
  }

  await prisma.$disconnect();
  process.exit(0);
}

verifyGoogleLogin().catch((e) => {
  console.error('❌ Verification error:', e);
  process.exit(1);
});
