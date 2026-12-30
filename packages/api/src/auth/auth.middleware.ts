import {
  Injectable,
  InternalServerErrorException,
  type NestMiddleware,
  UnauthorizedException,
} from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { isUuid } from '../common/utils/uuid.util';
import { UsersAuthService } from '../users/users-auth.service';
import type { AuthUser, JwtPayload } from './auth.types';
import { JwtService } from './jwt.service';

@Injectable()
export class AuthMiddleware implements NestMiddleware {
  constructor(
    private readonly jwtService: JwtService,
    private readonly users: UsersAuthService,
  ) {}

  async use(
    request: Request & { user?: AuthUser },
    response: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      request.user = await this.authenticate(request);
    } catch (error: unknown) {
      if (error instanceof UnauthorizedException) {
        response.setHeader('WWW-Authenticate', 'Bearer');
      }
      throw error;
    }
    next();
  }

  private async authenticate(request: Request): Promise<AuthUser> {
    const token = this.jwtService.extractTokenFromHeader(request);
    if (!token) {
      throw new UnauthorizedException('Authorization token required');
    }

    const payload = this.verifyToken(token);
    if (typeof payload.userId !== 'string' || !isUuid(payload.userId)) {
      throw new UnauthorizedException('Invalid token');
    }

    const result = await this.users.getActiveActor(payload.userId);
    switch (result.kind) {
      case 'success':
        return result.actor;
      case 'unavailable':
        throw new UnauthorizedException('User not found or inactive');
      case 'internal_error':
        throw new InternalServerErrorException('Internal server error');
    }
  }

  private verifyToken(token: string): JwtPayload {
    try {
      return this.jwtService.verifyToken(token);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Invalid token';
      throw new UnauthorizedException(message);
    }
  }
}
