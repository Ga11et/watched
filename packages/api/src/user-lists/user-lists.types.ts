import type { QueryResult } from '../common/query.types';
import type { ActionResult } from '../common/action.types';
import type { ListOwnerLookup } from '../users/users.types';
import type { UserBookDto } from './dto/response/user-book.dto';
import type { UserGameDto } from './dto/response/user-game.dto';
import type { UserMovieDto } from './dto/response/user-movie.dto';
import type { UserSeriesDto } from './dto/response/user-series.dto';

export interface UserListCounts {
  readonly books: number;
  readonly movies: number;
  readonly series: number;
  readonly games: number;
}

export interface ListReadAccess {
  ownerScope: ListOwnerLookup['scope'];
}

export type CreateUserMovieResult = Exclude<
  ActionResult<
    UserMovieDto,
    { readonly code: 'not_found' | 'conflict' | 'internal_error' }
  >,
  { status: 'skip' }
>;

export type UpdateUserMovieResult = Exclude<
  ActionResult<
    UserMovieDto,
    { readonly code: 'not_found' | 'forbidden' | 'internal_error' }
  >,
  { status: 'skip' }
>;

export interface ListsByOwner {
  books: UserBookDto[];
  movies: UserMovieDto[];
  series: UserSeriesDto[];
  games: UserGameDto[];
  authors: string[];
  directors: string[];
}

export type ListReadResult<T> = QueryResult<
  T,
  { readonly code: 'not_found' | 'internal_error' }
>;
