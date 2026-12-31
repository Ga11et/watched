import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { UserBook } from './entities/user-book.entity';
import { UserGame } from './entities/user-game.entity';
import { UserMovie } from './entities/user-movie.entity';
import { UserSeries } from './entities/user-series.entity';
import type { UserListCounts } from './user-lists.types';

@Injectable()
export class UserListsForUsersRepository {
  async countByUserId(
    userId: string,
    manager: EntityManager,
  ): Promise<UserListCounts> {
    return {
      books: await manager.countBy(UserBook, { userId }),
      movies: await manager.countBy(UserMovie, { userId }),
      series: await manager.countBy(UserSeries, { userId }),
      games: await manager.countBy(UserGame, { userId }),
    };
  }

  async deleteByUserId(userId: string, manager: EntityManager): Promise<void> {
    await manager.delete(UserBook, { userId });
    await manager.delete(UserMovie, { userId });
    await manager.delete(UserSeries, { userId });
    await manager.delete(UserGame, { userId });
  }
}
