import type { UserListCounts } from '../user-lists/user-lists.types';
import type { AuthUserDto } from './dto/response/auth-user.dto';
import type { UserDeletionSummaryDto } from './dto/response/user-deletion-summary.dto';
import type { UserDto } from './dto/response/user.dto';
import type { StoredUser, UserForAuth } from './users.types';

function profileFields(user: StoredUser) {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export function toUserDto(user: StoredUser, includeEmail: boolean): UserDto {
  return {
    ...profileFields(user),
    ...(includeEmail && { email: user.email }),
  };
}

export function toAuthUserDto(user: UserForAuth): AuthUserDto {
  return {
    ...profileFields(user),
    email: user.email,
  };
}

export function toUserDeletionSummaryDto(
  counts: UserListCounts,
): UserDeletionSummaryDto {
  return {
    books: counts.books,
    movies: counts.movies,
    series: counts.series,
    games: counts.games,
  };
}
