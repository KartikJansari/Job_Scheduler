import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  // Create demo user
  const hashedPassword = await bcrypt.hash('password123', 10);
  const user = await prisma.user.upsert({
    where: { email: 'user@reachinbox.ai' },
    update: {},
    create: {
      email: 'user@reachinbox.ai',
      name: 'Oliver Queen',
      passwordHash: hashedPassword,
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80',
    },
  });

  // Create default sender
  const sender = await prisma.sender.upsert({
    where: {
      userId_email: {
        userId: user.id,
        email: 'sender@reachinbox.ai',
      },
    },
    update: {},
    create: {
      userId: user.id,
      email: 'sender@reachinbox.ai',
      displayName: 'Oliver Queen',
      hourlyLimit: 200,
      enabled: true,
    },
  });

  console.log('✅ Seed completed successfully:');
  console.log(`   User: ${user.name} (${user.email})`);
  console.log(`   Sender: ${sender.displayName} (${sender.email})`);
}

main()
  .catch((e) => {
    console.error('❌ Seeding error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
