import { Injectable } from '@nestjs/common';
import { compare } from 'bcryptjs';
import { GUEST_USER_ID } from './users.constants';
import { toUserAccount } from './users.mapper';
import { UsersRepository } from './users.repository';
import type {
  ActiveActorResult,
  CurrentUserResult,
  GuestUserResult,
  LoginUserInput,
  LoginUserResult,
} from './users.types';

@Injectable()
export class UsersForAuthService {
  constructor(private readonly users: UsersRepository) {}

  async login(input: LoginUserInput): Promise<LoginUserResult> {
    const identifier = input.identifier.trim();
    if (!identifier) return { kind: 'invalid_credentials' };

    try {
      const user = await this.users.findLoginCandidate(identifier);
      if (!user || !(await compare(input.password, user.passwordHash))) {
        return { kind: 'invalid_credentials' };
      }
      if (!user.isActive) return { kind: 'inactive' };
      return { kind: 'success', user: toUserAccount(user) };
    } catch {
      return { kind: 'internal_error' };
    }
  }

  async getGuest(): Promise<GuestUserResult> {
    try {
      const guest = await this.users.findById(GUEST_USER_ID);
      if (!guest) return { kind: 'missing' };
      if (!guest.isActive) return { kind: 'inactive' };
      return { kind: 'success', user: toUserAccount(guest) };
    } catch {
      return { kind: 'internal_error' };
    }
  }

  async getCurrentProfile(userId: string): Promise<CurrentUserResult> {
    try {
      const user = await this.users.findById(userId);
      if (!user?.isActive) return { kind: 'unavailable' };
      return { kind: 'success', user: toUserAccount(user) };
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
