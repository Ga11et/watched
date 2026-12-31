import type { MovieDirectorDto } from '../directors/dto/response/movie-director.dto';
import type { UserListMovieDto } from './dto/response/user-list-movie.dto';
import type { MovieDto } from './dto/response/movie.dto';
import type { Movie } from './entities/movie.entity';
import type { MovieForList } from './movies.types';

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
    directors: movie.directors.map(
      ({ id, fullName, photo, comment, createdAt, updatedAt }) => ({
        id,
        fullName,
        photo,
        comment,
        createdAt,
        updatedAt,
      }),
    ),
  };
}

function movieDirectors(
  directors: MovieForList['directors'] | undefined,
): MovieDirectorDto[] {
  if (!directors) throw new Error('Не загружены режиссёры фильма');
  return directors
    .map((director) => ({
      id: director.id,
      fullName: director.fullName,
      photo: director.photo,
      comment: director.comment,
      createdAt: director.createdAt.toISOString(),
      updatedAt: director.updatedAt.toISOString(),
    }))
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
