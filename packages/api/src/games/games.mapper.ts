import { toGameDeveloperDto } from '../developers/developers.mapper';
import { toGamePublisherDto } from '../publishers/publishers.mapper';
import type { GameStatsDto } from './dto/response/game-stats.dto';
import type { GameDto } from './dto/response/game.dto';
import type { Game } from './entities/game.entity';
import type { GameStats } from './games.types';

export function toGameDto(game: Game): GameDto {
  if (!game.publishers || !game.developers) {
    throw new Error('Не загружены издатели или разработчики игры');
  }
  return {
    id: game.id,
    title: game.title,
    completionDate:
      game.completionDate instanceof Date
        ? game.completionDate.toISOString()
        : game.completionDate,
    playTimeHours: game.playTimeHours,
    comment: game.comment,
    rating: game.rating,
    cover: game.cover,
    publishers: game.publishers.map(toGamePublisherDto),
    developers: game.developers.map(toGameDeveloperDto),
    createdAt: game.createdAt.toISOString(),
    updatedAt: game.updatedAt.toISOString(),
  };
}

export function toGameStatsDto({
  total,
  thisMonth,
  avgRating,
}: GameStats): GameStatsDto {
  return { total, thisMonth, avgRating };
}
