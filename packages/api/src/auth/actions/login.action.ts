import { Injectable } from '@nestjs/common';
import { UsersForAuthService } from '../../users/users-for-auth.service';
import { toAuthResponseDto } from '../auth.mapper';
import type { LoginInput, LoginResult } from '../auth.types';
import { JwtService } from '../jwt.service';

@Injectable()
export class LoginAction {
  constructor(
    private readonly users: UsersForAuthService,
    private readonly jwt: JwtService,
  ) {}

  async execute(input: LoginInput): Promise<LoginResult> {
    try {
      const result = await this.users.login({
        identifier: input.identifier,
        password: input.password,
      });
      switch (result.kind) {
        case 'success':
          return {
            status: 'success',
            details: toAuthResponseDto(
              this.jwt.generateToken(result.user),
              result.user,
            ),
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
