import { PrismaClient, CampaignStatus, EmailStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting comprehensive database seed for ReachInbox...');

  // 1. Create Oliver Brown demo user (matches Figma templates)
  const hashedPassword = await bcrypt.hash('password123', 10);
  const user = await prisma.user.upsert({
    where: { email: 'oliver.brown@domain.io' },
    update: {},
    create: {
      email: 'oliver.brown@domain.io',
      name: 'Oliver Brown',
      passwordHash: hashedPassword,
      avatarUrl: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=120&auto=format&fit=crop&q=80',
    },
  });

  // 2. Create primary sender account for Oliver Brown
  const senderOliver = await prisma.sender.upsert({
    where: {
      userId_email: {
        userId: user.id,
        email: 'oliver.brown@domain.io',
      },
    },
    update: {},
    create: {
      userId: user.id,
      email: 'oliver.brown@domain.io',
      displayName: 'Oliver Brown',
      hourlyLimit: 200,
      enabled: true,
    },
  });

  // 3. Create secondary sender account (Amanda Clark for thread view)
  const senderAmanda = await prisma.sender.upsert({
    where: {
      userId_email: {
        userId: user.id,
        email: 'sender@example.com',
      },
    },
    update: {},
    create: {
      userId: user.id,
      email: 'sender@example.com',
      displayName: 'Amanda Clark',
      hourlyLimit: 200,
      enabled: true,
    },
  });

  // 4. Create Campaign for Scheduled Emails
  const scheduledCampaign = await prisma.campaign.create({
    data: {
      userId: user.id,
      senderId: senderOliver.id,
      subject: 'Follow-ups and Introductions',
      body: 'Hi, just wanted to follow up on our discussion and check in.',
      startTime: new Date(Date.now() + 3600000), // 1 hour in future
      delayBetweenEmails: 2,
      hourlyLimit: 200,
      status: CampaignStatus.SCHEDULED,
    },
  });

  // Scheduled Email 1: To John Smith (Figma Screen 2)
  await prisma.scheduledEmail.upsert({
    where: { idempotencyKey: 'seed-scheduled-john-smith' },
    update: {},
    create: {
      campaignId: scheduledCampaign.id,
      userId: user.id,
      senderId: senderOliver.id,
      recipient: 'john.smith@acme.corp',
      subject: 'Meeting follow-up - Scheduled',
      body: 'Hi John, just wanted to follow up on our meeting yesterday and confirm next steps.',
      scheduledAt: new Date(Date.now() + 3600000),
      status: EmailStatus.SCHEDULED,
      idempotencyKey: 'seed-scheduled-john-smith',
    },
  });

  // Scheduled Email 2: To Olive (Figma Screen 2)
  await prisma.scheduledEmail.upsert({
    where: { idempotencyKey: 'seed-scheduled-olive' },
    update: {},
    create: {
      campaignId: scheduledCampaign.id,
      userId: user.id,
      senderId: senderOliver.id,
      recipient: 'olive@reachinbox.ai',
      subject: 'Ramit, great to meet you - you\'ll love it',
      body: 'Hi Olive, just wanted to follow up on our meeting and introduce Ramit.',
      scheduledAt: new Date(Date.now() + 7200000),
      status: EmailStatus.SCHEDULED,
      idempotencyKey: 'seed-scheduled-olive',
    },
  });

  // 5. Create Campaign for Sent Emails
  const sentCampaign = await prisma.campaign.create({
    data: {
      userId: user.id,
      senderId: senderOliver.id,
      subject: 'Product Updates & Support',
      body: 'Campaign completed successfully.',
      startTime: new Date(Date.now() - 86400000),
      delayBetweenEmails: 2,
      hourlyLimit: 200,
      status: CampaignStatus.COMPLETED,
    },
  });

  // Sent Email 1: To Sarah Wilson (Figma Screen 4)
  await prisma.scheduledEmail.upsert({
    where: { idempotencyKey: 'seed-sent-sarah-wilson' },
    update: {},
    create: {
      campaignId: sentCampaign.id,
      userId: user.id,
      senderId: senderOliver.id,
      recipient: 'sarah.wilson@design.co',
      subject: 'Re: Project Update',
      body: 'Thanks for the update, Sarah. Looks good! We are proceeding with the implementation.',
      scheduledAt: new Date(Date.now() - 3600000),
      sentAt: new Date(Date.now() - 3590000),
      status: EmailStatus.SENT,
      previewUrl: 'https://ethereal.email/message/seed-sarah-sample',
      idempotencyKey: 'seed-sent-sarah-wilson',
    },
  });

  // Sent Email 2: To Support (Figma Screen 4)
  await prisma.scheduledEmail.upsert({
    where: { idempotencyKey: 'seed-sent-support' },
    update: {},
    create: {
      campaignId: sentCampaign.id,
      userId: user.id,
      senderId: senderOliver.id,
      recipient: 'support@reachinbox.ai',
      subject: 'Issue with login',
      body: 'I am having trouble logging in to the dashboard using standard SSO.',
      scheduledAt: new Date(Date.now() - 7200000),
      sentAt: new Date(Date.now() - 7195000),
      status: EmailStatus.SENT,
      previewUrl: 'https://ethereal.email/message/seed-support-sample',
      idempotencyKey: 'seed-sent-support',
    },
  });

  // Sent Email 3: Detailed Tennis Coach Thread (Figma Screen 5)
  await prisma.scheduledEmail.upsert({
    where: { idempotencyKey: 'seed-sent-detail-coach' },
    update: {},
    create: {
      id: 'mjwyt44-bm52w01-seed',
      campaignId: sentCampaign.id,
      userId: user.id,
      senderId: senderAmanda.id,
      recipient: 'oliver.brown@domain.io',
      subject: 'Oliver, hello there!',
      body: `<p>Hey Oliver,</p>
<p>You've just RECEIVED something</p>
<div style="margin: 20px 0; padding: 16px; background-color: #FFFBEB; border-left: 4px solid #F59E0B; border-radius: 8px;">
  <p style="margin: 0; font-weight: bold; color: #D97706;">⚡ Extremely Exclusive—Only 4 Spots Worldwide Per Year | $25,000 investment ⚡</p>
  <p style="margin: 8px 0 0 0; color: #374151;">⚡ To explore securing your private transformation, simply reply right now with <strong>"FLY OUT FIX"</strong>.</p>
</div>
<p>Your coach for world-class performance,</p>
<p><strong>Grant</strong></p>
<p><em>P.S. Always remember that you can develop world class technique! 🚀</em></p>`,
      scheduledAt: new Date(Date.now() - 14400000),
      sentAt: new Date(Date.now() - 14395000),
      status: EmailStatus.SENT,
      previewUrl: 'https://ethereal.email/message/seed-tennis-coach',
      idempotencyKey: 'seed-sent-detail-coach',
    },
  });

  console.log('✅ Comprehensive Seed completed successfully!');
  console.log(`   User: ${user.name} (${user.email}) - Password: password123`);
  console.log(`   Senders: ${senderOliver.email}, ${senderAmanda.email}`);
  console.log('   Scheduled Emails seeded: 2 (John Smith, Olive)');
  console.log('   Sent Emails seeded: 3 (Sarah Wilson, Support, Coach detail thread)');
}

main()
  .catch((e) => {
    console.error('❌ Seeding error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
