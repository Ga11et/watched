import type { MovieDirectorDto } from '../directors/dto/response/movie-director.dto';
import type { UserListMovieDto } from './dto/response/user-list-movie.dto';
import type { MovieDto } from './dto/response/movie.dto';
import type { Movie } from './entities/movie.entity';

function movieDirectors(movie: Movie): MovieDirectorDto[] {
  if (!movie.directors) throw new Error('Не загружены режиссёры фильма');
  return movie.directors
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
    directors: movieDirectors(movie),
    createdAt: movie.createdAt.toISOString(),
    updatedAt: movie.updatedAt.toISOString(),
  };
}

export function toUserListMovieDto(movie: Movie): UserListMovieDto {
  return {
    id: movie.id,
    title: movie.title,
    genre: movie.genre,
    releaseYear: movie.releaseYear,
    poster: movie.poster,
    directors: movieDirectors(movie),
    createdAt: movie.createdAt.toISOString(),
    updatedAt: movie.updatedAt.toISOString(),
  };
}
