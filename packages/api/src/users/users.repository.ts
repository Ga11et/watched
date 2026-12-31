import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, QueryFailedError, Repository } from 'typeorm';
import { isUuid } from '../common/utils/uuid.util';
import { User } from './entities/user.entity';
import type {
  ActiveActor,
  ListOwnerLookup,
  StoredUser,
  TakenIdentifiers,
  UserChanges,
  UserListFilters,
  UserProfile,
} from './users.types';

@Injectable()
export class UsersRepository {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  findAll({
    search,
    role,
    isActive,
    searchEmail,
  }: UserListFilters): Promise<StoredUser[]> {
    const query = this.users.createQueryBuilder('user');
    if (isActive !== undefined) {
      query.andWhere('user.isActive = :isActive', { isActive });
    }
    if (role !== undefined) {
      query.andWhere('user.role = :role', { role });
    }
    if (search !== undefined) {
      const fields = ['user.name', 'user.username'];
      if (searchEmail) fields.push('user.email');
      const matches = fields.map(
        (field) => `STRPOS(LOWER(${field}), LOWER(:search)) > 0`,
      );
      query.andWhere(`(${matches.join(' OR ')})`, { search });
    }
    return query
      .orderBy('user.createdAt', 'DESC')
      .addOrderBy('user.id', 'ASC')
      .getMany();
  }

  private byIdentifier(identifier: string, manager: EntityManager) {
    const query = manager.createQueryBuilder(User, 'user');
    return isUuid(identifier)
      ? query.where('user.id = :identifier', { identifier })
      : query.where('LOWER(user.username) = LOWER(:identifier)', {
          identifier,
        });
  }

  findByIdentifier(
    identifier: string,
    manager: EntityManager = this.users.manager,
  ): Promise<StoredUser | null> {
    return this.byIdentifier(identifier, manager).getOne();
  }

  findByIdentifierForUpdate(
    identifier: string,
    manager: EntityManager,
  ): Promise<StoredUser | null> {
    return this.byIdentifier(identifier, manager)
      .setLock('pessimistic_write')
      .getOne();
  }

  findById(id: string): Promise<StoredUser | null> {
    return this.users.findOneBy({ id });
  }

  hasVisibleOwner(
    { userId, scope }: ListOwnerLookup,
    manager: EntityManager,
  ): Promise<boolean> {
    return manager.existsBy(User, {
      id: userId,
      ...(scope !== 'all' && { isActive: true }),
    });
  }

  findActiveActor(id: string): Promise<ActiveActor | null> {
    return this.users.findOne({
      select: { id: true, role: true },
      where: { id, isActive: true },
    });
  }

  async findLoginCandidate(identifier: string): Promise<User | null> {
    // Старый логин мог совпасть с адресом другой учётной записи.
    const candidates = await this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where(
        'LOWER(user.username) = LOWER(:identifier) OR LOWER(user.email) = LOWER(:identifier)',
        { identifier },
      )
      .take(2)
      .getMany();
    return candidates.length === 1 ? (candidates[0] ?? null) : null;
  }

  async takenIdentifiers(
    fields: UserProfile,
    manager: EntityManager,
    current?: StoredUser,
  ): Promise<TakenIdentifiers> {
    const otherUsers = () => {
      const query = manager.createQueryBuilder(User, 'user');
      if (current) query.where('user.id <> :id', { id: current.id });
      return query;
    };
    const { username, email } = fields;
    return {
      username:
        username !== null &&
        username !== current?.username &&
        (await otherUsers()
          .andWhere('LOWER(user.username) = LOWER(:username)', { username })
          .getExists()),
      email:
        email !== null &&
        email !== current?.email &&
        (await otherUsers()
          .andWhere(
            '(LOWER(user.email) = LOWER(:email) OR LOWER(user.username) = LOWER(:email))',
            { email },
          )
          .getExists()),
    };
  }

  uniqueConflict(error: unknown): TakenIdentifiers | null {
    if (!(error instanceof QueryFailedError)) return null;
    const driverError: unknown = error.driverError;
    if (
      typeof driverError !== 'object' ||
      driverError === null ||
      !('code' in driverError) ||
      driverError.code !== '23505' ||
      !('constraint' in driverError)
    ) {
      return null;
    }
    switch (driverError.constraint) {
      case 'user_username_lower_uq':
        return { username: true, email: false };
      case 'user_email_lower_uq':
        return { username: false, email: true };
      default:
        return null;
    }
  }

  create(
    user: Pick<
      User,
      'name' | 'username' | 'email' | 'role' | 'isActive' | 'passwordHash'
    >,
    manager: EntityManager,
  ): Promise<StoredUser> {
    const users = manager.getRepository(User);
    return users.save(users.create(user));
  }

  async update(
    id: string,
    changes: UserChanges,
    manager: EntityManager,
  ): Promise<StoredUser> {
    await manager.update(User, { id }, changes);
    return manager.findOneByOrFail(User, { id });
  }

  async remove(id: string, manager: EntityManager): Promise<void> {
    const { affected } = await manager.delete(User, { id });
    if (affected !== 1) throw new Error('Не удалось удалить пользователя');
  }
}
