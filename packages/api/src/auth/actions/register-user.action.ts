import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CreateUserAction } from '../../users/actions/create-user.action';
import { toAuthUserDto } from '../../users/users.mapper';
import type { CreateUserInput } from '../../users/users.types';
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
    private readonly createUser: CreateUserAction,
    private readonly jwt: JwtService,
  ) {}

  async execute(input: CreateUserInput): Promise<RegisterUserResult> {
    try {
      return await this.db.transaction(async (manager) => {
        const result = await this.createUser.execute(input, manager);
        if (result.status === 'error') {
          if (result.details.code === 'invalid') {
            throw new InvalidRegistration(result.details.violations);
          }
          throw new Error(result.message);
        }

        return {
          status: 'success',
          details: {
            token: this.jwt.generateToken(result.details),
            user: toAuthUserDto(result.details),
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
