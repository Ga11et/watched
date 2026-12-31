import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { Public } from './auth.decorators';
import type { AuthUser } from './auth.types';
import { ResolveSessionQuery } from './queries/resolve-session.query';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly resolveSession: ResolveSessionQuery,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.get(Public, context.getHandler())) return true;

    const http = context.switchToHttp();
    const request = http.getRequest<Request & { user?: AuthUser }>();
    const header = request.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) {
      http.getResponse<Response>().setHeader('WWW-Authenticate', 'Bearer');
      throw new UnauthorizedException('Authorization token required');
    }

    const result = await this.resolveSession.execute(token);
    if (result.status === 'error') {
      if (result.details.code === 'internal_error') {
        throw new InternalServerErrorException('Internal server error');
      }
      http.getResponse<Response>().setHeader('WWW-Authenticate', 'Bearer');
      throw new UnauthorizedException(result.message);
    }

    request.user = result.details;
    return true;
  }
}

export const jsonOnlyGuard: CanActivate = {
  canActivate(context) {
    const request = context.switchToHttp().getRequest<Request>();
    if (!request.is('application/json')) {
      throw new UnsupportedMediaTypeException('Ожидается application/json');
    }
    return true;
  },
};

export const emptyBodyGuard: CanActivate = {
  canActivate(context) {
    const { headers } = context.switchToHttp().getRequest<Request>();
    if (Number(headers['content-length']) > 0 || headers['transfer-encoding']) {
      throw new UnprocessableEntityException('Тело запроса не допускается');
    }
    return true;
  },
};
