import { Injectable } from '@nestjs/common';
import { UsersForAuthService } from '../../users/users-for-auth.service';
import type { ResolveSessionResult } from '../auth.types';
import { JwtService } from '../jwt.service';

@Injectable()
export class ResolveSessionAction {
  constructor(
    private readonly jwt: JwtService,
    private readonly users: UsersForAuthService,
  ) {}

  async execute(token: string): Promise<ResolveSessionResult> {
    try {
      const verified = this.jwt.verifyToken(token);
      if (verified.kind !== 'valid') {
        return {
          status: 'error',
          details: { code: verified.kind },
          message:
            verified.kind === 'expired' ? 'Token expired' : 'Invalid token',
        };
      }

      const result = await this.users.getActiveActor(verified.userId);
      switch (result.kind) {
        case 'success':
          return {
            status: 'success',
            details: result.actor,
            message: 'Сессия подтверждена',
          };
        case 'unavailable':
          return {
            status: 'error',
            details: { code: result.kind },
            message: 'User not found or inactive',
          };
        case 'internal_error':
          return {
            status: 'error',
            details: { code: result.kind },
            message: 'Не удалось получить активного пользователя',
          };
      }
    } catch {
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось проверить сессию',
      };
    }
  }
}
