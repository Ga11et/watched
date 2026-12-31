import type { QueryResult } from '../common/query.types';
import type { UserListMovieDto } from '../movies/dto/response/user-list-movie.dto';
import type { ListOwnerLookup } from '../users/users.types';
import type { UserBook } from './entities/user-book.entity';
import type { UserGame } from './entities/user-game.entity';
import type { UserMovie } from './entities/user-movie.entity';
import type { UserSeries } from './entities/user-series.entity';

export interface UserListCounts {
  readonly books: number;
  readonly movies: number;
  readonly series: number;
  readonly games: number;
}

export interface ListReadAccess {
  ownerScope: ListOwnerLookup['scope'];
}

export type UserMovieResponse = Pick<
  UserMovie,
  | 'id'
  | 'userId'
  | 'rating'
  | 'watchedAt'
  | 'comment'
  | 'createdAt'
  | 'updatedAt'
> & {
  movie: UserListMovieDto;
};

export interface ListsByOwner {
  books: UserBook[];
  movies: UserMovieResponse[];
  series: UserSeries[];
  games: UserGame[];
  authors: string[];
  directors: string[];
}

export type ListReadResult<T> = QueryResult<
  T,
  { readonly code: 'not_found' | 'internal_error' }
>;
