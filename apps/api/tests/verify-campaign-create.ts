import { createApp } from '../src/app.js';
import request from 'supertest';
import { prisma } from '../src/utils/db.js';

async function testCampaignCreate() {
  console.log('Testing Campaign Creation with screenshot payload...');
  const app = createApp();

  // Test with Oliver Brown session or default sender
  const user = await prisma.user.findFirst({
    where: { email: 'oliver.brown@domain.io' },
  });

  if (!user) throw new Error('User not found');

  // Payload exactly matching what was on screen
  const payload = {
    senderId: 'snd_default_oliver_brown', // string ID from fallback or seed
    subject: 'hii',
    body: 'hhwhwhixhhy',
    recipients: ['harsh@gmail.com'],
    startTime: null,
    delayBetweenEmails: 0,
    hourlyLimit: 0, // '00' from screen
  };

  const res = await request(app)
    .post('/api/campaigns')
    .send(payload);

  console.log('Status:', res.status);
  console.log('Body:', res.body);

  if (res.status === 201 && res.body?.success) {
    console.log('✅ Campaign created successfully without validation error!');
  } else {
    throw new Error('Failed to create campaign: ' + JSON.stringify(res.body));
  }

  await prisma.$disconnect();
  process.exit(0);
}

testCampaignCreate().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
