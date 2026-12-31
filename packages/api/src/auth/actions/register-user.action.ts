import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UsersForAuthService } from '../../users/users-for-auth.service';
import { toAuthUserDto } from '../../users/users.mapper';
import type { RegisterUserInput } from '../../users/users.types';
import type { RegisterUserResult } from '../auth.types';
import { JwtService } from '../jwt.service';

class InvalidRegistration extends Error {
  constructor(readonly violations: Readonly<Record<string, string>>) {
    super('Некорректные данные регистрации');
  }
}

@Injectable()
export class RegisterUserAction {
  constructor(
    private readonly db: DataSource,
    private readonly users: UsersForAuthService,
    private readonly jwt: JwtService,
  ) {}

  async execute(input: RegisterUserInput): Promise<RegisterUserResult> {
    try {
      return await this.db.transaction(async (manager) => {
        const result = await this.users.register(input, manager);
        if (result.kind === 'invalid') {
          throw new InvalidRegistration(result.violations);
        }
        if (result.kind === 'internal_error') {
          throw new Error('Не удалось создать пользователя');
        }

        return {
          status: 'success',
          details: {
            token: this.jwt.generateToken(result.user),
            user: toAuthUserDto(result.user),
          },
          message: 'Пользователь зарегистрирован',
        };
      });
    } catch (error: unknown) {
      if (error instanceof InvalidRegistration) {
        return {
          status: 'error',
          details: { code: 'invalid', violations: error.violations },
          message: error.message,
        };
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось зарегистрировать пользователя',
      };
    }
  }
}
