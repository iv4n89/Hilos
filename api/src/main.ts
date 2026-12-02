import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Caddy -> nginx -> api
  app.set('trust proxy', 2);
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  // Orígenes de la app nativa (Capacitor). Solo Bearer, sin cookies cross-site.
  const origins = (process.env.CORS_ORIGINS ?? 'https://localhost,capacitor://localhost,http://localhost')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors({ origin: origins, credentials: false, allowedHeaders: ['Content-Type', 'Authorization'], maxAge: 86400 });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port, '0.0.0.0');
  Logger.log(`API escuchando en :${port}`, 'Bootstrap');
}
bootstrap();
