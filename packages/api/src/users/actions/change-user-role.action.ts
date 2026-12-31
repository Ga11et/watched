import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { UserRole } from '../users.constants';
import { UsersService } from '../users.service';
import type {
  AccountManagementAccess,
  ChangeUserRoleResult,
} from '../users.types';

@Injectable()
export class ChangeUserRoleAction {
  constructor(
    private readonly db: DataSource,
    private readonly users: UsersService,
  ) {}

  async execute(
    access: AccountManagementAccess,
    identifier: string,
    role: UserRole,
  ): Promise<ChangeUserRoleResult> {
    try {
      if (!access.canManageAccounts) {
        return {
          status: 'error',
          details: { code: 'forbidden' },
          message: 'Admin access required',
        };
      }

      return await this.db.transaction(async (manager) => {
        const target = await this.users.getRoleChangeTargetForUpdate(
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
          { role },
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
          message: 'Роль пользователя изменена',
        };
      });
    } catch {
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось изменить роль пользователя',
      };
    }
  }
}
