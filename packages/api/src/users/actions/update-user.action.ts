import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { normalizeUser } from '../users.rules';
import { UsersService } from '../users.service';
import type {
  UpdateUserResult,
  UserEditAccess,
  UserProfile,
} from '../users.types';

@Injectable()
export class UpdateUserAction {
  constructor(
    private readonly db: DataSource,
    private readonly users: UsersService,
  ) {}

  async execute(
    access: UserEditAccess,
    identifier: string,
    input: Partial<UserProfile>,
  ): Promise<UpdateUserResult> {
    try {
      if (!access.editScope) {
        return {
          status: 'error',
          details: { code: 'forbidden' },
          message: 'Cannot edit this user',
        };
      }

      return await this.db.transaction(async (manager) => {
        const target = await this.users.getEditTargetForUpdate(
          access,
          identifier,
          manager,
        );
        if (target.kind !== 'allowed') {
          return {
            status: 'error',
            details: { code: target.kind },
            message: target.message,
          };
        }

        const saved = await this.users.saveChanges(
          access,
          target.user,
          normalizeUser(input),
          manager,
        );
        if (saved.kind === 'invalid') {
          return {
            status: 'error',
            details: { code: 'invalid', violations: saved.violations },
            message: 'Некорректные данные пользователя',
          };
        }
        return {
          status: 'success',
          details: saved.user,
          message: 'Профиль обновлён',
        };
      });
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
        message: 'Не удалось обновить профиль',
      };
    }
  }
}
