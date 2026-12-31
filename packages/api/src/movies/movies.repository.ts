import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, In, Repository } from 'typeorm';
import { violatesForeignKey } from '../common/utils/foreign-key.util';
import type { ListMoviesQueryDto } from './dto/query/list-movies-query.dto';
import { Movie } from './entities/movie.entity';
import type { MovieStats } from './movies.types';

@Injectable()
export class MoviesRepository {
  constructor(
    @InjectRepository(Movie) private readonly movies: Repository<Movie>,
  ) {}

  findAll({
    search,
    directorId,
    sortBy,
    sortOrder = sortBy === undefined ? 'DESC' : 'ASC',
    limit,
  }: ListMoviesQueryDto): Promise<Movie[]> {
    const query = this.movies
      .createQueryBuilder('movie')
      .leftJoinAndSelect('movie.directors', 'director');
    if (search !== undefined) {
      query.where('STRPOS(LOWER(movie.title), LOWER(:search)) > 0', { search });
    }
    if (directorId !== undefined) {
      query.innerJoin(
        'movie.directors',
        'selected',
        'selected.id = :directorId',
        { directorId },
      );
    }
    // Ограничиваем число фильмов, не обрезая строки с их режиссёрами.
    return query
      .orderBy(`movie.${sortBy ?? 'createdAt'}`, sortOrder)
      .addOrderBy('movie.id', 'ASC')
      .take(limit)
      .getMany();
  }

  async getStats(): Promise<MovieStats> {
    const start = "date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'UTC')";
    const stats = await this.movies
      .createQueryBuilder('movie')
      .select('COUNT(*)::int', 'total')
      .addSelect(
        `COUNT(*) FILTER (
          WHERE movie.createdAt >= ${start}
            AND movie.createdAt < ${start} + INTERVAL '1 month'
        )::int`,
        'thisMonth',
      )
      .getRawOne<MovieStats>();
    if (!stats) throw new Error('Не получена статистика фильмов');
    return stats;
  }

  findForList(
    ids: readonly string[],
    manager: EntityManager,
  ): Promise<Movie[]> {
    return manager.find(Movie, {
      where: { id: In(ids) },
      relations: { directors: true },
    });
  }

  findIdsByTitle(
    title: string,
    manager: EntityManager,
  ): Promise<Pick<Movie, 'id'>[]> {
    return manager.find(Movie, {
      where: { title },
      select: { id: true },
      take: 2,
    });
  }

  findById(id: string): Promise<Movie | null> {
    return this.movies.findOne({
      where: { id },
      relations: { directors: true },
    });
  }

  findByIdForUpdate(id: string, manager: EntityManager): Promise<Movie | null> {
    return manager.findOne(Movie, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  isDirectorConflict(error: unknown): boolean {
    return violatesForeignKey(error, 'movie_directors_directorId_fkey');
  }

  async save(
    movie: Movie,
    directorIds: readonly string[] | undefined,
    manager: EntityManager,
  ): Promise<Movie | null> {
    // Без directorIds связь не загружена и TypeORM её не изменяет.
    if (directorIds !== undefined) {
      manager.merge(Movie, movie, {
        directors: directorIds.map((id) => ({ id: id.toLowerCase() })),
      });
    }
    try {
      await manager.save(Movie, movie);
    } catch (error: unknown) {
      if (this.isDirectorConflict(error)) {
        return null;
      }
      throw error;
    }
    const saved = await manager.findOneOrFail(Movie, {
      where: { id: movie.id },
      relations: { directors: true },
    });
    // Уже существующая связь может исчезнуть каскадно без новой вставки.
    if (
      directorIds !== undefined &&
      saved.directors &&
      saved.directors.length !== directorIds.length
    ) {
      return null;
    }
    return saved;
  }

  async remove(id: string, manager: EntityManager): Promise<boolean> {
    try {
      await manager.delete(Movie, id);
      return true;
    } catch (error: unknown) {
      if (violatesForeignKey(error, 'user_movies_movieId_fkey')) {
        return false;
      }
      throw error;
    }
  }

  isPosterInUse(poster: string): Promise<boolean> {
    return this.movies.existsBy({ poster });
  }
}
