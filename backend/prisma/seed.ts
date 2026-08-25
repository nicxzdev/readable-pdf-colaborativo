import 'dotenv/config';
import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const name = process.env.ADMIN_NAME ?? 'Administrador';
  const email = process.env.ADMIN_EMAIL ?? 'admin@readable.dev';
  const password = process.env.ADMIN_PASSWORD ?? 'admin123';

  const passwordHash = await bcrypt.hash(password, 10);

  const admin = await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      name,
      email,
      passwordHash,
      role: Role.ADMIN,
    },
  });

  // Usuário comum de exemplo para testar colaboração
  const userEmail = 'leitor@readable.dev';
  await prisma.user.upsert({
    where: { email: userEmail },
    update: {},
    create: {
      name: 'Leitor Exemplo',
      email: userEmail,
      passwordHash: await bcrypt.hash('leitor123', 10),
      role: Role.USER,
    },
  });

  console.log('Seed concluído.');
  console.log(`Admin:  ${admin.email} / ${password}`);
  console.log(`Comum:  ${userEmail} / leitor123`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
