import { Injectable } from '@nestjs/common';
import { compare, hash } from 'bcryptjs';
import type { EntityManager } from 'typeorm';
import { GUEST_USER_ID, UserRole } from './users.constants';
import { UsersRepository } from './users.repository';
import { identifierViolations, validateUser } from './users.rules';
import type {
  ActiveActorResult,
  CurrentUserResult,
  GuestUserResult,
  LoginUserInput,
  LoginUserResult,
  RegisterUserInput,
  RegisterUserResult,
  StoredUser,
  UserForAuth,
} from './users.types';

@Injectable()
export class UsersForAuthService {
  constructor(private readonly users: UsersRepository) {}

  private profile(user: StoredUser): UserForAuth {
    return {
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  async register(
    input: RegisterUserInput,
    manager: EntityManager,
  ): Promise<RegisterUserResult> {
    const profile = {
      name: input.name.trim(),
      username: input.username?.trim() || null,
      email: input.email?.trim() || null,
    };
    const violations = validateUser(profile);
    if (!input.password.trim()) violations.password = 'Password is required';
    if (Object.keys(violations).length) return { kind: 'invalid', violations };

    try {
      const taken = await this.users.takenIdentifiers(profile, manager);
      if (taken.username || taken.email) {
        return { kind: 'invalid', violations: identifierViolations(taken) };
      }

      const user = await this.users.create(
        {
          ...profile,
          passwordHash: await hash(input.password, 10),
          role: UserRole.USER,
          isActive: true,
        },
        manager,
      );
      return { kind: 'success', user: this.profile(user) };
    } catch (error: unknown) {
      const conflict = this.users.uniqueConflict(error);
      if (conflict) {
        return { kind: 'invalid', violations: identifierViolations(conflict) };
      }
      return { kind: 'internal_error' };
    }
  }

  async login(input: LoginUserInput): Promise<LoginUserResult> {
    const identifier = input.identifier.trim();
    if (!identifier) return { kind: 'invalid_credentials' };

    try {
      const user = await this.users.findLoginCandidate(identifier);
      if (!user || !(await compare(input.password, user.passwordHash))) {
        return { kind: 'invalid_credentials' };
      }
      if (!user.isActive) return { kind: 'inactive' };
      return { kind: 'success', user: this.profile(user) };
    } catch {
      return { kind: 'internal_error' };
    }
  }

  async getGuest(): Promise<GuestUserResult> {
    try {
      const guest = await this.users.findById(GUEST_USER_ID);
      if (!guest) return { kind: 'missing' };
      if (!guest.isActive) return { kind: 'inactive' };
      return { kind: 'success', user: this.profile(guest) };
    } catch {
      return { kind: 'internal_error' };
    }
  }

  async getCurrentProfile(userId: string): Promise<CurrentUserResult> {
    try {
      const user = await this.users.findById(userId);
      if (!user?.isActive) return { kind: 'unavailable' };
      return { kind: 'success', user: this.profile(user) };
    } catch {
      return { kind: 'internal_error' };
    }
  }

  async getActiveActor(userId: string): Promise<ActiveActorResult> {
    try {
      const user = await this.users.findActiveActor(userId);
      if (!user) return { kind: 'unavailable' };
      return { kind: 'success', actor: { id: user.id, role: user.role } };
    } catch {
      return { kind: 'internal_error' };
    }
  }
}
