import { toDeveloperGameDto } from '../games/games-for-companies.mapper';
import type { DeveloperForGame } from './developers.types';
import type { DeveloperDetailsDto } from './dto/response/developer-details.dto';
import type { DeveloperStatsDto } from './dto/response/developer-stats.dto';
import type { DeveloperDto } from './dto/response/developer.dto';
import type { GameDeveloperDto } from './dto/response/game-developer.dto';
import type { Developer } from './entities/developer.entity';

export function toDeveloperDto(developer: Developer): DeveloperDto {
  return {
    id: developer.id,
    fullName: developer.fullName,
    photo: developer.photo,
    comment: developer.comment,
    createdAt: developer.createdAt.toISOString(),
    updatedAt: developer.updatedAt.toISOString(),
  };
}

export function toDeveloperDetailsDto(
  developer: Developer,
): DeveloperDetailsDto {
  if (!developer.games) throw new Error('Игры разработчика не загружены');
  return {
    ...toDeveloperDto(developer),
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
