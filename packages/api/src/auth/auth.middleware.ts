import {
  Injectable,
  InternalServerErrorException,
  type NestMiddleware,
  UnauthorizedException,
} from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ResolveSessionAction } from './actions/resolve-session.action';
import type { AuthUser } from './auth.types';

@Injectable()
export class AuthMiddleware implements NestMiddleware {
  constructor(private readonly resolveSession: ResolveSessionAction) {}

  async use(
    request: Request & { user?: AuthUser },
    response: Response,
    next: NextFunction,
  ): Promise<void> {
    const header = request.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) {
      response.setHeader('WWW-Authenticate', 'Bearer');
      throw new UnauthorizedException('Authorization token required');
    }

    const result = await this.resolveSession.execute(token);
    if (result.status === 'error') {
      if (result.details.code === 'internal_error') {
        throw new InternalServerErrorException('Internal server error');
      }
      response.setHeader('WWW-Authenticate', 'Bearer');
      throw new UnauthorizedException(result.message);
    }

    request.user = result.details;
    next();
  }
}
