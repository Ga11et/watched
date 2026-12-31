import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { toMovieForList } from './movies.mapper';
import { MoviesRepository } from './movies.repository';
import type { MovieForList, MovieMatch } from './movies.types';

@Injectable()
export class MoviesForUserListsService {
  constructor(private readonly movies: MoviesRepository) {}

  async findByTitle(
    title: string,
    manager: EntityManager,
  ): Promise<MovieMatch> {
    try {
      const [first, second] = await this.movies.findIdsByTitle(title, manager);
      if (!first) return { kind: 'missing' };
      if (second) return { kind: 'ambiguous' };
      return { kind: 'found', id: first.id };
    } catch {
      throw new Error('Не удалось найти фильм по названию');
    }
  }

  async byIds(
    ids: readonly string[],
    manager: EntityManager,
  ): Promise<ReadonlyMap<string, MovieForList>> {
    if (!ids.length) return new Map();
    try {
      const movies = await this.movies.findForList([...new Set(ids)], manager);
      return new Map(movies.map((movie) => [movie.id, toMovieForList(movie)]));
    } catch {
      throw new Error('Не удалось получить фильмы для списка');
    }
  }
}
