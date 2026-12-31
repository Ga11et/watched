import {
  toDirectorForMovie,
  toMovieDirectorDto,
} from '../directors/directors.mapper';
import type { DirectorForMovie } from '../directors/directors.types';
import type { MovieDirectorDto } from '../directors/dto/response/movie-director.dto';
import type { MovieStatsDto } from './dto/response/movie-stats.dto';
import type { MovieDto } from './dto/response/movie.dto';
import type { UserListMovieDto } from './dto/response/user-list-movie.dto';
import type { Movie } from './entities/movie.entity';
import type { MovieForList, MovieStats } from './movies.types';

export function toMovieForList(movie: Movie): MovieForList {
  if (!movie.directors) throw new Error('Не загружены режиссёры фильма');
  return {
    id: movie.id,
    title: movie.title,
    genre: movie.genre,
    releaseYear: movie.releaseYear,
    poster: movie.poster,
    createdAt: movie.createdAt,
    updatedAt: movie.updatedAt,
    directors: movie.directors.map(toDirectorForMovie),
  };
}

function movieDirectors(
  directors: readonly DirectorForMovie[] | undefined,
): MovieDirectorDto[] {
  if (!directors) throw new Error('Не загружены режиссёры фильма');
  return directors
    .map(toMovieDirectorDto)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function toMovieDto(movie: Movie): MovieDto {
  return {
    id: movie.id,
    title: movie.title,
    genre: movie.genre,
    releaseYear: movie.releaseYear,
    poster: movie.poster,
    directors: movieDirectors(movie.directors),
    createdAt: movie.createdAt.toISOString(),
    updatedAt: movie.updatedAt.toISOString(),
  };
}

export function toUserListMovieDto(movie: MovieForList): UserListMovieDto {
  return {
    id: movie.id,
    title: movie.title,
    genre: movie.genre,
    releaseYear: movie.releaseYear,
    poster: movie.poster,
    directors: movieDirectors(movie.directors),
    createdAt: movie.createdAt.toISOString(),
    updatedAt: movie.updatedAt.toISOString(),
  };
}

export function toMovieStatsDto({
  total,
  thisMonth,
}: MovieStats): MovieStatsDto {
  return { total, thisMonth };
}
