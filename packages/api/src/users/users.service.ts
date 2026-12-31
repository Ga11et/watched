import { Injectable, NotFoundException } from '@nestjs/common';
import { hash } from 'bcryptjs';
import type { EntityManager } from 'typeorm';
import type { ListUsersQueryDto } from './dto/query/list-users-query.dto';
import type { AuthUserDto } from './dto/response/auth-user.dto';
import type { UserDto } from './dto/response/user.dto';
import { GUEST_USER_ID, UserRole } from './users.constants';
import { toAuthUserDto, toUserAccount, toUserDto } from './users.mapper';
import { UsersRepository } from './users.repository';
import {
  hasUserChanges,
  identifierViolations,
  validateUser,
} from './users.rules';
import type {
  AccountManagementAccess,
  ChangeTarget,
  DeletionTarget,
  SaveChangesResult,
  StoredUser,
  UserAccount,
  UserChanges,
  UserEditAccess,
  UserProfile,
  UsersAccess,
} from './users.types';

const notFound = { kind: 'user_not_found', message: 'User not found' } as const;

@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}

  async getCurrentProfile(userId: string): Promise<AuthUserDto | null> {
    const user = await this.users.findById(userId);
    return user?.isActive ? toAuthUserDto(user) : null;
  }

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
  ): StoredUser | null {
    return user && (user.isActive || access.readScope === 'all') ? user : null;
  }

  async findOne(access: UsersAccess, identifier: string): Promise<UserDto> {
    const user = this.visibleUser(
      await this.users.findByIdentifier(identifier),
      access,
    );
    if (!user) throw new NotFoundException(notFound.message);
    return toUserDto(user, this.canReadEmail(access, user));
  }

  async saveNewAccount(
    profile: UserProfile,
    password: string,
    manager: EntityManager,
  ): Promise<UserAccount> {
    const user = await this.users.create(
      {
        ...profile,
        passwordHash: await hash(password, 10),
        role: UserRole.USER,
        isActive: true,
      },
      manager,
    );
    return toUserAccount(user);
  }

  async checkIdentifiers(
    profile: UserProfile,
    manager: EntityManager,
    current?: StoredUser,
  ): Promise<Record<string, string> | null> {
    const taken = await this.users.takenIdentifiers(profile, manager, current);
    return taken.username || taken.email ? identifierViolations(taken) : null;
  }

  uniqueViolations(error: unknown): Record<string, string> | null {
    const conflict = this.users.uniqueConflict(error);
    return conflict ? identifierViolations(conflict) : null;
  }

  private async findVisibleForUpdate(
    access: UsersAccess,
    identifier: string,
    manager: EntityManager,
  ) {
    const user = await this.users.findByIdentifierForUpdate(
      identifier,
      manager,
    );
    return this.visibleUser(user, access);
  }

  async getEditTargetForUpdate(
    editor: UserEditAccess,
    identifier: string,
    manager: EntityManager,
  ): Promise<ChangeTarget<'forbidden' | 'shared_guest'>> {
    const user = await this.findVisibleForUpdate(editor, identifier, manager);
    if (!user) return notFound;
    if (editor.editScope === 'own' && editor.actorId !== user.id) {
      return { kind: 'forbidden', message: 'Cannot edit this user' };
    }
    if (user.id === GUEST_USER_ID) {
      return { kind: 'shared_guest', message: 'Cannot edit guest account' };
    }
    return { kind: 'allowed', user };
  }

  async getRoleChangeTargetForUpdate(
    access: AccountManagementAccess,
    identifier: string,
    manager: EntityManager,
  ): Promise<ChangeTarget<'shared_guest'>> {
    const user = await this.findVisibleForUpdate(access, identifier, manager);
    if (!user) return notFound;
    if (user.id === GUEST_USER_ID) {
      return {
        kind: 'shared_guest',
        message: 'Cannot change guest account role',
      };
    }
    return { kind: 'allowed', user };
  }

  async getDeactivationTargetForUpdate(
    access: AccountManagementAccess,
    identifier: string,
    manager: EntityManager,
  ): Promise<ChangeTarget<'self'>> {
    const user = await this.findVisibleForUpdate(access, identifier, manager);
    if (!user) return notFound;
    if (user.id === access.actorId) {
      return { kind: 'self', message: 'Cannot deactivate self' };
    }
    return { kind: 'allowed', user };
  }

  async saveChanges(
    access: UsersAccess,
    current: StoredUser,
    changes: UserChanges,
    manager: EntityManager,
  ): Promise<SaveChangesResult> {
    const next = { ...current, ...changes };
    const violations = validateUser(next);
    if (Object.keys(violations).length) return { kind: 'invalid', violations };

    const taken = await this.checkIdentifiers(next, manager, current);
    if (taken) return { kind: 'invalid', violations: taken };

    // Повторная запись прежних значений сохраняет updatedAt.
    const saved = hasUserChanges(current, next)
      ? await this.users.update(current.id, changes, manager)
      : current;
    return {
      kind: 'saved',
      user: toUserDto(saved, this.canReadEmail(access, saved)),
    };
  }

  async getDeletionTarget(
    access: AccountManagementAccess,
    identifier: string,
    manager: EntityManager,
  ): Promise<DeletionTarget> {
    const user = await this.users.findByIdentifier(identifier, manager);
    return this.checkDeletion(access, user);
  }

  async getDeletionTargetForUpdate(
    access: AccountManagementAccess,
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
    access: AccountManagementAccess,
    user: StoredUser | null,
  ): DeletionTarget {
    if (!user) return notFound;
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
