import { Body, Controller, Get, HttpCode, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { IsString, MaxLength } from 'class-validator';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import { SESSION_COOKIE } from './auth.guard';
import { Public } from './public.decorator';

class LoginDto {
  @IsString() @MaxLength(100) username: string;
  @IsString() @MaxLength(200) password: string;
}

const SESSION_DAYS = 30;
const same = (a: string, b: string) =>
  timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

@Controller('auth')
export class AuthController {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const user = this.config.getOrThrow<string>('APP_USERNAME');
    const pass = this.config.getOrThrow<string>('APP_PASSWORD');
    const ok = same(dto.username, user) && same(dto.password, pass);
    if (!ok) throw new UnauthorizedException('Usuario o contraseña incorrectos');
    const token = await this.jwt.signAsync({ sub: user }, { expiresIn: `${SESSION_DAYS}d` });
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: this.config.get('COOKIE_SECURE', 'false') === 'true',
      maxAge: SESSION_DAYS * 24 * 3600 * 1000,
      path: '/',
    });
    // La app Android no comparte dominio con la API: usa el token como Bearer.
    return { username: user, token };
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  @Get('me')
  me(@Req() req: Request & { user?: { sub: string } }) {
    return { username: req.user?.sub };
  }
}
