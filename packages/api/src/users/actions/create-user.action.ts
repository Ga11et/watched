import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { newUserProfile, validateNewUser } from '../users.rules';
import { UsersService } from '../users.service';
import type { CreateUserInput, CreateUserResult } from '../users.types';

@Injectable()
export class CreateUserAction {
  constructor(private readonly users: UsersService) {}

  // Транзакцией управляет вызывающий action. При ошибке он обязан её откатить.
  async execute(
    input: CreateUserInput,
    manager: EntityManager,
  ): Promise<CreateUserResult> {
    try {
      const profile = newUserProfile(input);
      const violations = validateNewUser(profile, input.password);
      if (Object.keys(violations).length) {
        return {
          status: 'error',
          details: { code: 'invalid', violations },
          message: 'Некорректные данные пользователя',
        };
      }

      const taken = await this.users.checkIdentifiers(profile, manager);
      if (taken) {
        return {
          status: 'error',
          details: { code: 'invalid', violations: taken },
          message: 'Логин или почта уже заняты',
        };
      }

      const user = await this.users.saveNewAccount(
        profile,
        input.password,
        manager,
      );
      return {
        status: 'success',
        details: user,
        message: 'Пользователь создан',
      };
    } catch (error: unknown) {
      const violations = this.users.uniqueViolations(error);
      if (violations) {
        return {
          status: 'error',
          details: { code: 'invalid', violations },
          message: 'Логин или почта уже заняты',
        };
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось создать пользователя',
      };
    }
  }
}
