import { Injectable } from '@nestjs/common';
import { UsersForAuthService } from '../../users/users-for-auth.service';
import { toAuthUserDto } from '../../users/users.mapper';
import type { LoginUserInput } from '../../users/users.types';
import type { LoginResult } from '../auth.types';
import { JwtService } from '../jwt.service';

@Injectable()
export class LoginAction {
  constructor(
    private readonly users: UsersForAuthService,
    private readonly jwt: JwtService,
  ) {}

  async execute(input: LoginUserInput): Promise<LoginResult> {
    try {
      const result = await this.users.login(input);
      switch (result.kind) {
        case 'success':
          return {
            status: 'success',
            details: {
              token: this.jwt.generateToken(result.user),
              user: toAuthUserDto(result.user),
            },
            message: 'Пользователь вошёл в систему',
          };
        case 'invalid_credentials':
          return {
            status: 'error',
            details: { code: result.kind },
            message: 'Invalid credentials',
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
            message: 'Не удалось проверить данные для входа',
          };
      }
    } catch {
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось выполнить вход',
      };
    }
  }
}
