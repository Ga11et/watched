import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import type { AuthUser } from '../auth/auth.types';
import type { UpdateUserDto } from './dto/body/update-user.dto';
import type { ListUsersQueryDto } from './dto/query/list-users-query.dto';
import type { UserDto } from './dto/response/user.dto';
import { GUEST_USER_ID, UserRole } from './users.constants';
import { UsersRepository } from './users.repository';
import {
  identifierViolations,
  normalizeUser,
  validateUser,
} from './users.rules';
import type { DeletionTarget, StoredUser, UserChanges } from './users.types';

@Injectable()
export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly db: DataSource,
  ) {}

  private toUserDto(user: StoredUser, actor: AuthUser): UserDto {
    return {
      id: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
      ...((actor.role === UserRole.ADMIN || user.id === actor.id) && {
        email: user.email,
      }),
    };
  }

  async findAll(actor: AuthUser, query: ListUsersQueryDto): Promise<UserDto[]> {
    const admin = actor.role === UserRole.ADMIN;
    const isActive = admin ? query.isActive : true;
    const users = await this.users.findAll({
      searchEmail: admin,
      ...(query.search !== undefined && { search: query.search }),
      ...(admin && query.role !== undefined && { role: query.role }),
      ...(isActive !== undefined && { isActive }),
    });
    return users.map((user) => this.toUserDto(user, actor));
  }

  private visibleUser(user: StoredUser | null, actor: AuthUser): StoredUser {
    if (!user || (!user.isActive && actor.role !== UserRole.ADMIN)) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  async findOne(actor: AuthUser, identifier: string): Promise<UserDto> {
    const user = await this.users.findByIdentifier(identifier);
    return this.toUserDto(this.visibleUser(user, actor), actor);
  }

  update(
    actor: AuthUser,
    identifier: string,
    dto: UpdateUserDto,
  ): Promise<UserDto> {
    return this.changeUser(actor, identifier, (user) => {
      if (
        actor.role !== UserRole.ADMIN &&
        (actor.role !== UserRole.USER || actor.id !== user.id)
      ) {
        throw new ForbiddenException('Cannot edit this user');
      }
      if (user.id === GUEST_USER_ID) {
        throw new ConflictException('Cannot edit guest account');
      }
      return normalizeUser(dto);
    });
  }

  changeRole(
    actor: AuthUser,
    identifier: string,
    role: UserRole,
  ): Promise<UserDto> {
    return this.changeUser(actor, identifier, (user) => {
      if (user.id === GUEST_USER_ID) {
        throw new ConflictException('Cannot change guest account role');
      }
      return { role };
    });
  }

  deactivate(actor: AuthUser, identifier: string): Promise<UserDto> {
    return this.changeUser(actor, identifier, (user) => {
      if (user.id === actor.id) {
        throw new ConflictException('Cannot deactivate self');
      }
      return { isActive: false };
    });
  }

  private async changeUser(
    actor: AuthUser,
    identifier: string,
    getChanges: (user: StoredUser) => UserChanges,
  ): Promise<UserDto> {
    try {
      return await this.db.transaction(async (manager) => {
        const user = await this.users.findByIdentifierForUpdate(
          identifier,
          manager,
        );
        const current = this.visibleUser(user, actor);
        const changes = getChanges(current);
        const next = { ...current, ...changes };
        const violations = validateUser(next);
        if (Object.keys(violations).length) {
          throw new UnprocessableEntityException({ violations });
        }

        const taken = await this.users.takenIdentifiers(next, current, manager);
        if (taken.username || taken.email) {
          throw new UnprocessableEntityException({
            violations: identifierViolations(taken),
          });
        }

        // Для профилей повторная запись прежних значений сохраняет updatedAt.
        if (
          next.name === current.name &&
          next.username === current.username &&
          next.email === current.email &&
          next.role === current.role &&
          next.isActive === current.isActive
        ) {
          return this.toUserDto(current, actor);
        }
        const updated = await this.users.update(current.id, changes, manager);
        return this.toUserDto(updated, actor);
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
    actor: AuthUser,
    identifier: string,
    manager: EntityManager,
  ): Promise<DeletionTarget> {
    if (actor.role !== UserRole.ADMIN) {
      return { kind: 'forbidden', message: 'Admin access required' };
    }
    const user = await this.users.findByIdentifier(identifier, manager);
    return this.checkDeletion(actor, user);
  }

  async getDeletionTargetForUpdate(
    actor: AuthUser,
    identifier: string,
    manager: EntityManager,
  ): Promise<DeletionTarget> {
    if (actor.role !== UserRole.ADMIN) {
      return { kind: 'forbidden', message: 'Admin access required' };
    }
    const user = await this.users.findByIdentifierForUpdate(
      identifier,
      manager,
    );
    return this.checkDeletion(actor, user);
  }

  private checkDeletion(
    actor: AuthUser,
    user: StoredUser | null,
  ): DeletionTarget {
    if (!user) return { kind: 'user_not_found', message: 'User not found' };
    if (user.id === actor.id) {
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
