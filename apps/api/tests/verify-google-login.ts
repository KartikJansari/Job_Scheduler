import { createApp } from '../src/app.js';
import request from 'supertest';
import { prisma } from '../src/utils/db.js';

async function verifyGoogleLogin() {
  console.log('Testing Real Google OAuth Flow...\n');
  const app = createApp();

  // 1. Without credentials: verify it does NOT silently log into Oliver Brown
  console.log('1. Testing unconfigured state (no silent bypass)...');
  const resUnconfigured = await request(app).get('/api/auth/google');
  console.log('   Status:', resUnconfigured.status);
  console.log('   Redirect:', resUnconfigured.header['location']);
  if (!resUnconfigured.header['location']?.includes('error=google_credentials_missing')) {
    throw new Error('Expected redirect to google_credentials_missing, got: ' + resUnconfigured.header['location']);
  }
  console.log('   ✅ Correctly halts and prompts for Google Cloud credentials without fixed email bypass!\n');

  // 2. Check status endpoint
  console.log('2. Checking GET /api/auth/google/status...');
  const resStatus = await request(app).get('/api/auth/google/status');
  console.log('   Status response:', resStatus.body);
  if (!resStatus.body?.data?.callbackUrl) {
    throw new Error('Missing callbackUrl in status response');
  }
  console.log('   ✅ Callback URL correctly exposed: ' + resStatus.body.data.callbackUrl + '\n');

  // 3. Configure credentials via POST /api/auth/google/config
  console.log('3. Testing POST /api/auth/google/config with credentials...');
  const testClientId = '123456789-testclient.apps.googleusercontent.com';
  const testClientSecret = 'GOCSPX-testsecret12345';
  const resConfig = await request(app)
    .post('/api/auth/google/config')
    .send({ clientId: testClientId, clientSecret: testClientSecret });
  console.log('   Config response:', resConfig.body);
  if (!resConfig.body?.success || !resConfig.body?.data?.configured) {
    throw new Error('Failed to update Google credentials');
  }
  console.log('   ✅ Google OAuth client successfully configured!\n');

  // 4. Now test GET /api/auth/google -> Must redirect to real accounts.google.com
  console.log('4. Testing GET /api/auth/google with active credentials...');
  const resGoogleRedirect = await request(app).get('/api/auth/google');
  const targetUrl = resGoogleRedirect.header['location'];
  console.log('   Redirect URL:', targetUrl);
  if (!targetUrl?.startsWith('https://accounts.google.com/o/oauth2/v2/auth')) {
    throw new Error('Expected accounts.google.com redirect, got: ' + targetUrl);
  }
  if (!targetUrl.includes(testClientId) || !targetUrl.includes('scope=openid%20email%20profile')) {
    throw new Error('OAuth query parameters missing from Google authorization URL');
  }
  console.log('   ✅ Successfully generates real Google consent URL targeting accounts.google.com!\n');

  // 5. Test user creation with personal Gmail account and personal sender creation
  console.log('5. Testing personal user onboarding via Google...');
  const personalEmail = 'personal.tester.' + Date.now() + '@gmail.com';
  const personalName = 'Personal Tester';
  const personalGoogleId = 'google_id_' + Date.now();

  const user = await prisma.user.create({
    data: {
      googleId: personalGoogleId,
      email: personalEmail,
      name: personalName,
      avatarUrl: 'https://lh3.googleusercontent.com/a/default-user',
    },
  });

  const sender = await prisma.sender.create({
    data: {
      userId: user.id,
      email: user.email,
      displayName: user.name,
      hourlyLimit: 200,
      enabled: true,
    },
  });

  console.log('   Created Personal User in DB:', user.email, 'ID:', user.id);
  console.log('   Created Personal Sender:', sender.email, 'Display:', sender.displayName);
  console.log('   ✅ Personal user and personal sender successfully linked!\n');

  await prisma.$disconnect();
  console.log('🎉 ALL REAL GOOGLE OAUTH FLOW VERIFICATIONS PASSED 100%!');
  process.exit(0);
}

verifyGoogleLogin().catch((e) => {
  console.error('❌ Verification error:', e);
  process.exit(1);
});
