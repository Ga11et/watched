import type { ActionResult } from '../common/action.types';
import type { MovieDto } from './dto/response/movie.dto';

export interface UpdateMovieIds {
  readonly ownerId: string;
  readonly movieId: string;
}

type WriteErrorCode =
  'directors_not_found' | 'poster_unavailable' | 'internal_error';

export type CreateMovieResult = Exclude<
  ActionResult<MovieDto, { readonly code: WriteErrorCode }>,
  { status: 'skip' }
>;

export type UpdateMovieResult = Exclude<
  ActionResult<MovieDto, { readonly code: 'movie_not_found' | WriteErrorCode }>,
  { status: 'skip' }
>;

export type DeleteMovieResult = Exclude<
  ActionResult<
    readonly [],
    { readonly code: 'movie_not_found' | 'movie_in_use' | 'internal_error' }
  >,
  { status: 'skip' }
>;
