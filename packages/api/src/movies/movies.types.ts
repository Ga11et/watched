import type { ActionResult } from '../common/action.types';
import type { DirectorForMovie } from '../directors/directors.types';
import type { MovieDto } from './dto/response/movie.dto';

export interface MovieStats {
  readonly total: number;
  readonly thisMonth: number;
}

export interface CreateMovieInput {
  readonly ownerId: string;
  readonly title: string;
  readonly genre?: string | null;
  readonly releaseYear?: number | null;
  readonly posterId?: string | null;
  readonly directorIds?: readonly string[];
}

export interface UpdateMovieInput {
  readonly ownerId: string;
  readonly movieId: string;
  readonly title?: string;
  readonly genre?: string | null;
  readonly releaseYear?: number | null;
  readonly posterId?: string | null;
  readonly directorIds?: readonly string[];
}

export interface DeleteMovieInput {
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

export type MovieMatch =
  | { readonly kind: 'missing' }
  | { readonly kind: 'ambiguous' }
  | { readonly kind: 'found'; readonly id: string };

export interface MovieForList {
  readonly id: string;
  readonly title: string;
  readonly genre: string | null;
  readonly releaseYear: number | null;
  readonly poster: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly directors: readonly DirectorForMovie[];
}
