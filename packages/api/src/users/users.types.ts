import type { ActionResult } from '../common/action.types';
import type { QueryResult } from '../common/query.types';
import type { UserDeletionSummaryDto } from './dto/response/user-deletion-summary.dto';
import type { UserDto } from './dto/response/user.dto';
import type { User } from './entities/user.entity';
import type { UserRole } from './users.constants';

type UserEditScope = 'own' | 'any';

export interface ListOwnerLookup {
  readonly userId: string;
  readonly scope: 'active' | 'all';
}

export type ListOwnerVisibility = 'visible' | 'hidden' | 'internal_error';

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

export interface NewUserRecord extends UserProfile {
  readonly passwordHash: string;
  readonly role: UserRole;
  readonly isActive: boolean;
}

export interface TakenIdentifiers {
  readonly username: boolean;
  readonly email: boolean;
}

export interface CreateUserInput {
  readonly name: string;
  readonly username?: string | null;
  readonly email?: string | null;
  readonly password: string;
}

export interface UpdateUserInput {
  readonly access: UserEditAccess;
  readonly identifier: string;
  readonly name?: string;
  readonly username?: string | null;
  readonly email?: string | null;
}

export interface ChangeUserRoleInput {
  readonly access: AccountManagementAccess;
  readonly identifier: string;
  readonly role: UserRole;
}

export interface DeactivateUserInput {
  readonly access: AccountManagementAccess;
  readonly identifier: string;
}

export interface DeleteUserInput {
  readonly access: AccountManagementAccess;
  readonly identifier: string;
}

export interface LoginUserInput {
  readonly identifier: string;
  readonly password: string;
}

export interface UserAccount extends UserProfile {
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
  readonly user: UserAccount;
}

interface InternalError {
  readonly kind: 'internal_error';
}

interface InvalidUserFields {
  readonly code: 'invalid';
  readonly violations: Readonly<Record<string, string>>;
}

export type CreateUserResult = Exclude<
  ActionResult<
    UserAccount,
    InvalidUserFields | { readonly code: 'internal_error' }
  >,
  { status: 'skip' }
>;

export type LoginUserResult =
  | AuthProfileSuccess
  | { readonly kind: 'invalid_credentials' | 'inactive' }
  | InternalError;

export type GuestUserResult =
  | AuthProfileSuccess
  | { readonly kind: 'missing' | 'inactive' }
  | InternalError;

export type ActiveActorResult =
  | { readonly kind: 'success'; readonly actor: ActiveActor }
  | { readonly kind: 'unavailable' }
  | InternalError;

type UserConflict = 'shared_guest' | 'self';
type UserDenial = 'forbidden' | UserConflict;

export interface UserOperationError<Conflict extends UserDenial = UserDenial> {
  readonly code: 'user_not_found' | Conflict | 'internal_error';
}

export type ChangeTarget<Denial extends UserDenial> =
  | { readonly kind: 'allowed'; readonly user: StoredUser }
  | { readonly kind: 'user_not_found' | Denial; readonly message: string };

export type SaveChangesResult =
  | { readonly kind: 'saved'; readonly user: UserDto }
  | {
      readonly kind: 'invalid';
      readonly violations: Readonly<Record<string, string>>;
    };

type UserChangeResult<Conflict extends UserDenial> = Exclude<
  ActionResult<UserDto, InvalidUserFields | UserOperationError<Conflict>>,
  { status: 'skip' }
>;

export type UpdateUserResult = UserChangeResult<'forbidden' | 'shared_guest'>;
export type ChangeUserRoleResult = UserChangeResult<'shared_guest'>;
export type DeactivateUserResult = UserChangeResult<'self'>;

export type DeletionTarget =
  | { readonly kind: 'allowed'; readonly id: string }
  | {
      readonly kind: 'user_not_found' | UserConflict;
      readonly message: string;
    };

export type DeleteUserResult = Exclude<
  ActionResult<readonly [], UserOperationError<UserConflict>>,
  { status: 'skip' }
>;

export type UserDeletionSummaryResult = QueryResult<
  UserDeletionSummaryDto,
  UserOperationError<UserConflict>
>;
