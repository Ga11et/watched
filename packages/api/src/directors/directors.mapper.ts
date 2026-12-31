import type { DirectorForMovie } from './directors.types';
import type { DirectorStatsDto } from './dto/response/director-stats.dto';
import type { DirectorDto } from './dto/response/director.dto';
import type { MovieDirectorDto } from './dto/response/movie-director.dto';
import type { Director } from './entities/director.entity';

export function toDirectorDto(director: Director): DirectorDto {
  return {
    id: director.id,
    fullName: director.fullName,
    photo: director.photo,
    comment: director.comment,
    createdAt: director.createdAt.toISOString(),
    updatedAt: director.updatedAt.toISOString(),
  };
}

export function toDirectorStatsDto(total: number): DirectorStatsDto {
  return { total };
}

export function toDirectorForMovie(
  director: DirectorForMovie,
): DirectorForMovie {
  return {
    id: director.id,
    fullName: director.fullName,
    photo: director.photo,
    comment: director.comment,
    createdAt: director.createdAt,
    updatedAt: director.updatedAt,
  };
}

export function toMovieDirectorDto(
  director: DirectorForMovie,
): MovieDirectorDto {
  return {
    id: director.id,
    fullName: director.fullName,
    photo: director.photo,
    comment: director.comment,
    createdAt: director.createdAt.toISOString(),
    updatedAt: director.updatedAt.toISOString(),
  };
}
