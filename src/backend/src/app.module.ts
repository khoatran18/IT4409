// [CodeFlow · backend Studio]
// Module gốc của Studio API: ghép các module auth, users, projects, generate, workspaces, grants,
// audit, config, Redis, Prisma và guard toàn cục.

import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule } from './config/config.module';
import { RequestLoggerMiddleware } from './common/middleware/request-logger.middleware';
import { RateLimitGuard } from './common/guards/rate-limit.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { GenerateModule } from './modules/generate/generate.module';
import { WorkspacesModule } from './modules/workspaces/workspaces.module';
import { GrantsModule } from './modules/grants/grants.module';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    RedisModule,
    UsersModule,
    AuthModule,
    ProjectsModule,
    GenerateModule,
    WorkspacesModule,
    GrantsModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestLoggerMiddleware).forRoutes('*path');
  }
}
