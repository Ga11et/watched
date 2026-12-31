import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { isUuid } from '../common/utils/uuid.util';
import { UserBook } from './entities/user-book.entity';
import { UserGame } from './entities/user-game.entity';
import { UserMovie } from './entities/user-movie.entity';
import { UserSeries } from './entities/user-series.entity';
import type { UserListCounts } from './user-lists.types';

interface EntryOwner {
  id: string;
  userId: string;
}

@Injectable()
export class UserListsRepository {
  constructor(private readonly db: DataSource) {}

  async findOwnerId(
    list: keyof UserListCounts,
    id: string,
  ): Promise<string | null> {
    if (!isUuid(id)) return null;
    const entities = {
      books: UserBook,
      movies: UserMovie,
      series: UserSeries,
      games: UserGame,
    };
    const entry = await this.db.manager.findOne<EntryOwner>(entities[list], {
      where: { id },
      select: { id: true, userId: true },
    });
    return entry?.userId ?? null;
  }

  findMovie(id: string, manager: EntityManager): Promise<UserMovie | null> {
    return manager.findOne(UserMovie, {
      where: { id },
      relations: { movie: { directors: true } },
    });
  }

  booksByOwner(userId: string, manager: EntityManager): Promise<UserBook[]> {
    return manager.find(UserBook, {
      where: { userId },
      relations: { book: true },
    });
  }

  moviesByOwner(userId: string, manager: EntityManager): Promise<UserMovie[]> {
    return manager.find(UserMovie, {
      where: { userId },
      relations: { movie: { directors: true } },
    });
  }

  seriesByOwner(userId: string, manager: EntityManager): Promise<UserSeries[]> {
    return manager.findBy(UserSeries, { userId });
  }

  gamesByOwner(userId: string, manager: EntityManager): Promise<UserGame[]> {
    return manager.findBy(UserGame, { userId });
  }
}
