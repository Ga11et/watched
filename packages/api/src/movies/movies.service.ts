import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { EntityManager } from 'typeorm';
import { isUuid } from '../common/utils/uuid.util';
import type { UploadedFile } from '../files/files.types';
import type { ListMoviesQueryDto } from './dto/query/list-movies-query.dto';
import type { MovieDto } from './dto/response/movie.dto';
import type { MovieStatsDto } from './dto/response/movie-stats.dto';
import type { Movie } from './entities/movie.entity';
import { MovieInUseError, MovieNotFoundError } from './movies.errors';
import { toMovieDto } from './movies.mapper';
import { MoviesRepository } from './movies.repository';

const extensions = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/gif', '.gif'],
  ['image/webp', '.webp'],
  ['image/avif', '.avif'],
]);

@Injectable()
export class MoviesService {
  constructor(private readonly movies: MoviesRepository) {}

  async findAll(query: ListMoviesQueryDto): Promise<MovieDto[]> {
    const movies = await this.movies.findAll(query);
    return movies.map(toMovieDto);
  }

  getStats(): Promise<MovieStatsDto> {
    return this.movies.getStats();
  }

  async findOne(id: string): Promise<MovieDto> {
    const movie = isUuid(id) ? await this.movies.findById(id) : null;
    if (!movie) throw new NotFoundException(`Фильм с ID ${id} не найден`);
    return toMovieDto(movie);
  }

  async getByIdForUpdate(id: string, manager: EntityManager): Promise<Movie> {
    const movie = isUuid(id)
      ? await this.movies.findByIdForUpdate(id, manager)
      : null;
    if (!movie) throw new MovieNotFoundError(`Фильм с ID ${id} не найден`);
    return movie;
  }

  async save(
    movie: Movie,
    directorIds: readonly string[] | undefined,
    manager: EntityManager,
  ): Promise<MovieDto> {
    return toMovieDto(await this.movies.save(movie, directorIds, manager));
  }

  async remove(id: string, manager: EntityManager): Promise<void> {
    if (!(await this.movies.remove(id, manager))) {
      throw new MovieInUseError(
        'Фильм используется в пользовательских списках',
      );
    }
  }

  async savePoster({ path, contentType }: UploadedFile): Promise<string> {
    const name = randomUUID() + (extensions.get(contentType) ?? '.bin');
    const folder = join('uploads', 'movies');
    await mkdir(folder, { recursive: true });
    await copyFile(path, join(folder, name), constants.COPYFILE_EXCL);
    return `/uploads/movies/${name}`;
  }

  async removeUnusedPoster(poster: string): Promise<void> {
    if (!(await this.movies.isPosterInUse(poster))) {
      await this.removePoster(poster);
    }
  }

  async removePoster(poster: string): Promise<void> {
    const name = /^\/uploads\/movies\/([^/\\]+)$/.exec(poster)?.[1];
    if (!name || name === '.' || name === '..') {
      throw new Error('Недопустимый путь к постеру фильма');
    }
    await rm(join('uploads', 'movies', name), { force: true });
  }
}
