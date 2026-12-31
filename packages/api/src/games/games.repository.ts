import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, MoreThanOrEqual, Repository } from 'typeorm';
import { Game } from './entities/game.entity';
import type { GameCompanies, GameStats } from './games.types';

@Injectable()
export class GamesRepository {
  constructor(
    @InjectRepository(Game) private readonly games: Repository<Game>,
  ) {}

  findAll(
    sortBy?: string,
    sortOrder?: 'ASC' | 'DESC',
    limit?: string,
  ): Promise<Game[]> {
    const queryBuilder = this.games
      .createQueryBuilder('game')
      .leftJoinAndSelect('game.publishers', 'publisher')
      .leftJoinAndSelect('game.developers', 'developer');

    if (sortBy) {
      const validSortFields = [
        'title',
        'completionDate',
        'rating',
        'playTimeHours',
      ];
      if (validSortFields.includes(sortBy)) {
        queryBuilder.orderBy(`game.${sortBy}`, sortOrder || 'ASC');
      }
    } else {
      queryBuilder.orderBy('game.completionDate', 'DESC');
    }

    if (limit) {
      const limitNum = parseInt(limit, 10);
      if (!isNaN(limitNum) && limitNum > 0) {
        queryBuilder.take(limitNum);
      }
    }

    return queryBuilder.getMany();
  }

  findById(id: string): Promise<Game | null> {
    return this.games.findOne({
      where: { id },
      relations: { publishers: true, developers: true },
    });
  }

  findByIdForUpdate(id: string, manager: EntityManager): Promise<Game | null> {
    return manager.findOne(Game, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  async save(
    game: Game,
    { publisherIds, developerIds }: GameCompanies,
    manager: EntityManager,
  ): Promise<Game> {
    if (publisherIds !== undefined) {
      manager.merge(Game, game, {
        publishers: [...new Set(publisherIds)].map((id) => ({ id })),
      });
    }
    if (developerIds !== undefined) {
      manager.merge(Game, game, {
        developers: [...new Set(developerIds)].map((id) => ({ id })),
      });
    }
    await manager.save(Game, game);
    return manager.findOneOrFail(Game, {
      where: { id: game.id },
      relations: { publishers: true, developers: true },
    });
  }

  async remove(id: string, manager: EntityManager): Promise<void> {
    await manager.delete(Game, id);
  }

  isCoverInUse(cover: string): Promise<boolean> {
    return this.games.existsBy({ cover });
  }

  async getStats(): Promise<GameStats> {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [total, thisMonth, avgRatingResult] = await Promise.all([
      this.games.count(),
      this.games.count({
        where: {
          completionDate: MoreThanOrEqual(startOfMonth),
        },
      }),
      this.games
        .createQueryBuilder('game')
        .select('AVG(game.rating)', 'avgRating')
        .where('game.rating IS NOT NULL')
        .getRawOne<{ avgRating: string | null }>(),
    ]);

    return {
      total,
      thisMonth,
      avgRating: avgRatingResult?.avgRating
        ? parseFloat(avgRatingResult.avgRating)
        : 0,
    };
  }
}
