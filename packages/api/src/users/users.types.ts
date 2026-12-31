import type { ActionResult } from '../common/action.types';
import type { UserDeletionSummaryDto } from './dto/response/user-deletion-summary.dto';
import type { User } from './entities/user.entity';
import type { UserRole } from './users.constants';

export type UserEditScope = 'own' | 'any';

export interface UsersAccess {
  readonly actorId: string;
  readonly readScope: 'active' | 'all';
  readonly editScope: UserEditScope | null;
  readonly canManageAccounts: boolean;
}

export type UserEditAccess = UsersAccess & {
  readonly editScope: UserEditScope;
};
export type AccountManagementAccess = UsersAccess & {
  readonly canManageAccounts: true;
};

export interface UsersContext<Access extends UsersAccess = UsersAccess> {
  usersAccess: Access;
}

export type StoredUser = Pick<
  User,
  | 'id'
  | 'username'
  | 'email'
  | 'name'
  | 'role'
  | 'isActive'
  | 'createdAt'
  | 'updatedAt'
>;

export type UserChanges = Partial<
  Pick<StoredUser, 'name' | 'username' | 'email' | 'role' | 'isActive'>
>;

export interface UserListFilters {
  readonly search?: string;
  readonly role?: UserRole;
  readonly isActive?: boolean;
  readonly searchEmail: boolean;
}

export interface UserProfile {
  readonly name: string;
  readonly username: string | null;
  readonly email: string | null;
}

export interface TakenIdentifiers {
  readonly username: boolean;
  readonly email: boolean;
}

export interface RegisterUserInput {
  readonly name: string;
  readonly username?: string | null;
  readonly email?: string | null;
  readonly password: string;
}

export interface LoginUserInput {
  readonly identifier: string;
  readonly password: string;
}

export interface UserForAuth extends UserProfile {
  readonly id: string;
  readonly role: UserRole;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ActiveActor {
  readonly id: string;
  readonly role: UserRole;
}

interface AuthProfileSuccess {
  readonly kind: 'success';
  readonly user: UserForAuth;
}

interface InternalError {
  readonly kind: 'internal_error';
}

export type RegisterUserResult =
  | AuthProfileSuccess
  | {
      readonly kind: 'invalid';
      readonly violations: Readonly<Record<string, string>>;
    }
  | InternalError;

export type LoginUserResult =
  | AuthProfileSuccess
  | { readonly kind: 'invalid_credentials' | 'inactive' }
  | InternalError;

export type GuestUserResult =
  | AuthProfileSuccess
  | { readonly kind: 'missing' | 'inactive' }
  | InternalError;

export type CurrentUserResult =
  AuthProfileSuccess | { readonly kind: 'unavailable' } | InternalError;

export type ActiveActorResult =
  | { readonly kind: 'success'; readonly actor: ActiveActor }
  | { readonly kind: 'unavailable' }
  | InternalError;

type DeletionFailure = 'user_not_found' | 'self' | 'shared_guest';

export type DeletionTarget =
  | { readonly kind: 'allowed'; readonly id: string }
  | { readonly kind: DeletionFailure; readonly message: string };

export interface DeletionError {
  readonly code: DeletionFailure | 'forbidden' | 'internal_error';
}

export type DeleteUserResult = Exclude<
  ActionResult<readonly [], DeletionError>,
  { status: 'skip' }
>;

export type UserDeletionSummaryResult = Exclude<
  ActionResult<UserDeletionSummaryDto, DeletionError>,
  { status: 'skip' }
>;
