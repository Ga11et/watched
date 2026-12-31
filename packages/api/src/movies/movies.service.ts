import { Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { PublicImageStore } from '../common/public-image.store';
import { isUuid } from '../common/utils/uuid.util';
import type { UploadedFile } from '../files/files.types';
import type { ListMoviesQueryDto } from './dto/query/list-movies-query.dto';
import type { MovieDto } from './dto/response/movie.dto';
import type { MovieStatsDto } from './dto/response/movie-stats.dto';
import type { Movie } from './entities/movie.entity';
import { DirectorsNotFoundError, MovieInUseError } from './movies.errors';
import { toMovieDto, toMovieStatsDto } from './movies.mapper';
import { MoviesRepository } from './movies.repository';

@Injectable()
export class MoviesService {
  private readonly images = new PublicImageStore('movies');

  constructor(private readonly movies: MoviesRepository) {}

  async findAll(query: ListMoviesQueryDto): Promise<MovieDto[]> {
    const movies = await this.movies.findAll(query);
    return movies.map(toMovieDto);
  }

  async getStats(): Promise<MovieStatsDto> {
    return toMovieStatsDto(await this.movies.getStats());
  }

  async findOne(id: string): Promise<MovieDto> {
    const movie = isUuid(id) ? await this.movies.findById(id) : null;
    if (!movie) throw new NotFoundException(`Фильм с ID ${id} не найден`);
    return toMovieDto(movie);
  }

  async findByIdForUpdate(
    id: string,
    manager: EntityManager,
  ): Promise<Movie | null> {
    if (!isUuid(id)) return null;
    return this.movies.findByIdForUpdate(id, manager);
  }

  async save(
    movie: Movie,
    directorIds: readonly string[] | undefined,
    manager: EntityManager,
  ): Promise<MovieDto> {
    const saved = await this.movies.save(movie, directorIds, manager);
    if (!saved) throw new DirectorsNotFoundError();
    return toMovieDto(saved);
  }

  // Отложенный внешний ключ может сработать уже при COMMIT.
  isMissingDirectorError(error: unknown): boolean {
    return (
      error instanceof DirectorsNotFoundError ||
      this.movies.isDirectorConflict(error)
    );
  }

  async remove(id: string, manager: EntityManager): Promise<void> {
    if (!(await this.movies.remove(id, manager))) {
      throw new MovieInUseError(
        'Фильм используется в пользовательских списках',
      );
    }
  }

  savePoster(file: UploadedFile): Promise<string> {
    return this.images.save(file);
  }

  async removeUnusedPoster(poster: string): Promise<void> {
    if (!(await this.movies.isPosterInUse(poster))) {
      await this.removePoster(poster);
    }
  }

  removePoster(poster: string): Promise<void> {
    return this.images.remove(poster);
  }
}
