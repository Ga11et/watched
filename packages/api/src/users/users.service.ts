import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import type { UpdateUserDto } from './dto/body/update-user.dto';
import type { ListUsersQueryDto } from './dto/query/list-users-query.dto';
import type { UserDto } from './dto/response/user.dto';
import { GUEST_USER_ID, type UserRole } from './users.constants';
import { toUserDto } from './users.mapper';
import { UsersRepository } from './users.repository';
import {
  hasUserChanges,
  identifierViolations,
  normalizeUser,
  validateUser,
} from './users.rules';
import type {
  AccountManagementAccess,
  DeletionTarget,
  StoredUser,
  UserChanges,
  UserEditAccess,
  UsersAccess,
} from './users.types';

@Injectable()
export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly db: DataSource,
  ) {}

  async findAll(
    access: UsersAccess,
    query: ListUsersQueryDto,
  ): Promise<UserDto[]> {
    const readAll = access.readScope === 'all';
    const isActive = readAll ? query.isActive : true;
    const users = await this.users.findAll({
      searchEmail: readAll,
      ...(query.search !== undefined && { search: query.search }),
      ...(readAll && query.role !== undefined && { role: query.role }),
      ...(isActive !== undefined && { isActive }),
    });
    return users.map((user) =>
      toUserDto(user, this.canReadEmail(access, user)),
    );
  }

  private canReadEmail(access: UsersAccess, user: StoredUser): boolean {
    return access.readScope === 'all' || access.actorId === user.id;
  }

  private visibleUser(
    user: StoredUser | null,
    access: UsersAccess,
  ): StoredUser {
    if (!user || (!user.isActive && access.readScope !== 'all')) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  async findOne(access: UsersAccess, identifier: string): Promise<UserDto> {
    const user = this.visibleUser(
      await this.users.findByIdentifier(identifier),
      access,
    );
    return toUserDto(user, this.canReadEmail(access, user));
  }

  update(
    editor: UserEditAccess,
    identifier: string,
    dto: UpdateUserDto,
  ): Promise<UserDto> {
    return this.changeUser(editor, identifier, (user) => {
      if (editor.editScope === 'own' && editor.actorId !== user.id) {
        throw new ForbiddenException('Cannot edit this user');
      }
      if (user.id === GUEST_USER_ID) {
        throw new ConflictException('Cannot edit guest account');
      }
      return normalizeUser(dto);
    });
  }

  changeRole(
    access: AccountManagementAccess,
    identifier: string,
    role: UserRole,
  ): Promise<UserDto> {
    return this.changeUser(access, identifier, (user) => {
      if (user.id === GUEST_USER_ID) {
        throw new ConflictException('Cannot change guest account role');
      }
      return { role };
    });
  }

  deactivate(
    access: AccountManagementAccess,
    identifier: string,
  ): Promise<UserDto> {
    return this.changeUser(access, identifier, (user) => {
      if (user.id === access.actorId) {
        throw new ConflictException('Cannot deactivate self');
      }
      return { isActive: false };
    });
  }

  private async changeUser(
    access: UsersAccess,
    identifier: string,
    getChanges: (user: StoredUser) => UserChanges,
  ): Promise<UserDto> {
    try {
      return await this.db.transaction(async (manager) => {
        const user = await this.users.findByIdentifierForUpdate(
          identifier,
          manager,
        );
        const current = this.visibleUser(user, access);
        const changes = getChanges(current);
        const next = { ...current, ...changes };
        const violations = validateUser(next);
        if (Object.keys(violations).length) {
          throw new UnprocessableEntityException({ violations });
        }

        const taken = await this.users.takenIdentifiers(next, manager, current);
        if (taken.username || taken.email) {
          throw new UnprocessableEntityException({
            violations: identifierViolations(taken),
          });
        }

        // Повторная запись прежних значений сохраняет updatedAt.
        const saved = hasUserChanges(current, next)
          ? await this.users.update(current.id, changes, manager)
          : current;
        return toUserDto(saved, this.canReadEmail(access, saved));
      });
    } catch (error: unknown) {
      const conflict = this.users.uniqueConflict(error);
      if (!conflict) throw error;
      throw new UnprocessableEntityException({
        violations: identifierViolations(conflict),
      });
    }
  }

  async getDeletionTarget(
    access: UsersAccess,
    identifier: string,
    manager: EntityManager,
  ): Promise<DeletionTarget> {
    const user = await this.users.findByIdentifier(identifier, manager);
    return this.checkDeletion(access, user);
  }

  async getDeletionTargetForUpdate(
    access: UsersAccess,
    identifier: string,
    manager: EntityManager,
  ): Promise<DeletionTarget> {
    const user = await this.users.findByIdentifierForUpdate(
      identifier,
      manager,
    );
    return this.checkDeletion(access, user);
  }

  private checkDeletion(
    access: UsersAccess,
    user: StoredUser | null,
  ): DeletionTarget {
    if (!user) return { kind: 'user_not_found', message: 'User not found' };
    if (user.id === access.actorId) {
      return { kind: 'self', message: 'Cannot delete self' };
    }
    if (user.id === GUEST_USER_ID) {
      return { kind: 'shared_guest', message: 'Cannot delete guest account' };
    }
    return { kind: 'allowed', id: user.id };
  }

  remove(userId: string, manager: EntityManager): Promise<void> {
    return this.users.remove(userId, manager);
  }
}
