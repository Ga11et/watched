import { toDeveloperGameDto } from '../games/games-for-companies.mapper';
import type { DeveloperForGame } from './developers.types';
import type { DeveloperDto } from './dto/response/developer.dto';
import type { DeveloperListItemDto } from './dto/response/developer-list-item.dto';
import type { DeveloperStatsDto } from './dto/response/developer-stats.dto';
import type { GameDeveloperDto } from './dto/response/game-developer.dto';
import type { Developer } from './entities/developer.entity';

export function toDeveloperListItemDto(
  developer: Developer,
): DeveloperListItemDto {
  return {
    id: developer.id,
    fullName: developer.fullName,
    photo: developer.photo,
    comment: developer.comment,
    createdAt: developer.createdAt.toISOString(),
    updatedAt: developer.updatedAt.toISOString(),
  };
}

export function toDeveloperDto(developer: Developer): DeveloperDto {
  if (!developer.games) throw new Error('Игры разработчика не загружены');
  return {
    ...toDeveloperListItemDto(developer),
    games: developer.games.map(toDeveloperGameDto),
  };
}

export function toDeveloperStatsDto(total: number): DeveloperStatsDto {
  return { total };
}

export function toGameDeveloperDto(
  developer: DeveloperForGame,
): GameDeveloperDto {
  return {
    id: developer.id,
    fullName: developer.fullName,
    photo: developer.photo,
    comment: developer.comment,
    createdAt: developer.createdAt.toISOString(),
    updatedAt: developer.updatedAt.toISOString(),
  };
}
