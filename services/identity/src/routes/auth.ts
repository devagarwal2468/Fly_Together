import type { FastifyInstance } from 'fastify';
import { LoginInput, RefreshInput, RegisterInput } from '@ft/contracts';
import type { AuthService } from '../services/auth-service';

export function authRoutes(
  app: FastifyInstance,
  deps: { auth: AuthService; hashIp: (ip: string) => string | null },
): void {
  app.post('/auth/register', async (req, reply) => {
    const input = RegisterInput.parse(req.body);
    const result = await deps.auth.register(input, { ipHash: deps.hashIp(req.ip) });
    return reply.code(201).send(result);
  });

  // req.ip is the gateway's x-forwarded-for client only when TRUST_PROXY is on.
  app.post('/auth/login', async (req) =>
    deps.auth.login(LoginInput.parse(req.body), { clientIp: req.ip }),
  );

  app.post('/auth/refresh', async (req) => {
    const { refreshToken } = RefreshInput.parse(req.body);
    return deps.auth.refresh(refreshToken);
  });

  app.post('/auth/logout', async (req, reply) => {
    const { refreshToken } = RefreshInput.parse(req.body);
    await deps.auth.logout(refreshToken);
    return reply.code(204).send();
  });
}
