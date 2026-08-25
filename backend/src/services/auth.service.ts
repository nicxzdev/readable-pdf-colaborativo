import bcrypt from 'bcryptjs';
import type { PrismaClient } from '@prisma/client';
import type { RegisterInput } from '../schemas/auth.schema.js';

export class AuthService {
  constructor(private prisma: PrismaClient) {}

  async validateCredentials(email: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) return null;
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return null;
    return user;
  }

  async createUser(input: RegisterInput) {
    const exists = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (exists) {
      throw Object.assign(new Error('E-mail já cadastrado.'), { statusCode: 409 });
    }
    const passwordHash = await bcrypt.hash(input.password, 10);
    return this.prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        role: input.role,
      },
    });
  }
}
