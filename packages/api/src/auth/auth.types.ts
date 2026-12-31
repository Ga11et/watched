import type { Request } from 'express';
import type { ActionResult } from '../common/action.types';
import type { QueryResult } from '../common/query.types';
import type { UserRole } from '../users/users.constants';
import type { ActiveActor } from '../users/users.types';
import type { AuthResponseDto } from './dto/response/auth-response.dto';

export type AuthUser = ActiveActor;

export type RequestWithUser = Request & { user: AuthUser };

export interface JwtPayload {
  readonly userId: string;
  readonly username: string | null;
  readonly name: string;
  readonly role: UserRole;
  readonly iat?: number;
  readonly exp?: number;
}

export type VerifyTokenResult =
  | { readonly kind: 'valid'; readonly userId: string }
  | { readonly kind: 'invalid' | 'expired' };

export interface RegisterUserInput {
  readonly name: string;
  readonly username?: string | null;
  readonly email?: string | null;
  readonly password: string;
}

export interface LoginInput {
  readonly identifier: string;
  readonly password: string;
}

export type RegisterUserResult = Exclude<
  ActionResult<
    AuthResponseDto,
    | {
        readonly code: 'invalid';
        readonly violations: Readonly<Record<string, string>>;
      }
    | { readonly code: 'internal_error' }
  >,
  { status: 'skip' }
>;

export type LoginResult = Exclude<
  ActionResult<
    AuthResponseDto,
    { readonly code: 'invalid_credentials' | 'inactive' | 'internal_error' }
  >,
  { status: 'skip' }
>;

export type LoginAsGuestResult = Exclude<
  ActionResult<
    AuthResponseDto,
    { readonly code: 'missing' | 'inactive' | 'internal_error' }
  >,
  { status: 'skip' }
>;

export type ResolveSessionResult = QueryResult<
  AuthUser,
  { readonly code: 'invalid' | 'expired' | 'unavailable' | 'internal_error' }
>;
