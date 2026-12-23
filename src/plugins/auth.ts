import { FastifyRequest } from 'fastify';
import { AppError } from './errors';

export type Role = 'customer' | 'restaurant' | 'rider' | 'admin';

export function requireRole(...allowed: Role[]) {
  return async (req: FastifyRequest) => {
    try {
      await req.jwtVerify();
    } catch {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid JWT');
    }
    const user = req.user as { sub: string; role: Role };
    if (!allowed.includes(user.role)) {
      throw new AppError(403, 'FORBIDDEN', `Role ${user.role} cannot access this resource`);
    }
  };
}
