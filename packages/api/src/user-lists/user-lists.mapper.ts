import type { Movie } from '../movies/entities/movie.entity';
import { toUserListMovieDto } from '../movies/movies.mapper';
import type { UserMovie } from './entities/user-movie.entity';
import type { UserMovieResponse } from './user-lists.types';

export function toUserMovieResponse(
  record: UserMovie,
  movie: Movie,
): UserMovieResponse {
  return {
    id: record.id,
    userId: record.userId,
    rating: record.rating,
    watchedAt: record.watchedAt,
    comment: record.comment,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    movie: toUserListMovieDto(movie),
  };
}
