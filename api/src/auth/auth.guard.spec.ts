import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AuthGuard, SESSION_COOKIE } from './auth.guard';

describe('AuthGuard', () => {
  const jwt = new JwtService({ secret: 'x'.repeat(32) });
  const guard = new AuthGuard(jwt, new Reflector());
  const ctx = (req: object) =>
    ({ getHandler: () => () => null, getClass: () => class {}, switchToHttp: () => ({ getRequest: () => req }) }) as unknown as ExecutionContext;

  it('acepta la cookie de sesión (web)', async () => {
    const token = await jwt.signAsync({ sub: 'admin' });
    await expect(guard.canActivate(ctx({ headers: {}, cookies: { [SESSION_COOKIE]: token } }))).resolves.toBe(true);
  });

  it('acepta Authorization: Bearer (app Android)', async () => {
    const token = await jwt.signAsync({ sub: 'admin' });
    const req: { headers: object; cookies: object; user?: unknown } = { headers: { authorization: `Bearer ${token}` }, cookies: {} };
    await expect(guard.canActivate(ctx(req))).resolves.toBe(true);
    expect(req.user).toMatchObject({ sub: 'admin' });
  });

  it('rechaza tokens inválidos o ausentes', async () => {
    await expect(guard.canActivate(ctx({ headers: { authorization: 'Bearer nope' }, cookies: {} }))).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(guard.canActivate(ctx({ headers: {}, cookies: {} }))).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
