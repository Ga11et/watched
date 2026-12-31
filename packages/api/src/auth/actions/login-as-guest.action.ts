import { Injectable } from '@nestjs/common';
import { UsersForAuthService } from '../../users/users-for-auth.service';
import { toAuthResponseDto } from '../auth.mapper';
import type { LoginAsGuestResult } from '../auth.types';
import { JwtService } from '../jwt.service';

@Injectable()
export class LoginAsGuestAction {
  constructor(
    private readonly users: UsersForAuthService,
    private readonly jwt: JwtService,
  ) {}

  async execute(): Promise<LoginAsGuestResult> {
    try {
      const result = await this.users.getGuest();
      switch (result.kind) {
        case 'success':
          return {
            status: 'success',
            details: toAuthResponseDto(
              this.jwt.generateToken(result.user),
              result.user,
            ),
            message: 'Выполнен вход в общий гостевой аккаунт',
          };
        case 'missing':
          return {
            status: 'error',
            details: { code: result.kind },
            message: 'Guest account not found',
          };
        case 'inactive':
          return {
            status: 'error',
            details: { code: result.kind },
            message: 'User is inactive',
          };
        case 'internal_error':
          return {
            status: 'error',
            details: { code: result.kind },
            message: 'Не удалось получить гостевой аккаунт',
          };
      }
    } catch {
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось выполнить гостевой вход',
      };
    }
  }
}
