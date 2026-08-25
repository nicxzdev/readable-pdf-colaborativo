import type { FastifyPluginAsync } from 'fastify';
import { loginSchema, registerSchema } from '../schemas/auth.schema.js';
import { AuthService } from '../services/auth.service.js';
import type { JwtUser } from '../plugins/auth.js';

export const authRoutes: FastifyPluginAsync = async (app) => {
  const service = new AuthService(app.prisma);

  // POST /auth/login — autentica e devolve o JWT
  app.post('/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ message: 'Dados inválidos.', details: parsed.error.flatten() });
    }
    const { email, password } = parsed.data;
    const user = await service.validateCredentials(email, password);
    if (!user) {
      return reply.status(401).send({ message: 'Credenciais inválidas.' });
    }
    const payload: JwtUser = {
      sub: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    };
    const token = app.jwt.sign(payload);
    return reply.send({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  });

  // GET /auth/me — devolve o usuário autenticado
  app.get('/me', { onRequest: [app.authenticate] }, async (request) => {
    return { user: request.user };
  });

  // POST /auth/register — cria usuário (restrito a admin)
  app.post('/register', { onRequest: [app.requireAdmin] }, async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ message: 'Dados inválidos.', details: parsed.error.flatten() });
    }
    try {
      const user = await service.createUser(parsed.data);
      return reply.status(201).send({
        user: { id: user.id, name: user.name, email: user.email, role: user.role },
      });
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode ?? 500;
      return reply.status(statusCode).send({ message: (err as Error).message });
    }
  });
};
