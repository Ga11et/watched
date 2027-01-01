import { toPublisherGameDto } from '../games/games-for-companies.mapper';
import type { GamePublisherDto } from './dto/response/game-publisher.dto';
import type { PublisherDto } from './dto/response/publisher.dto';
import type { PublisherListItemDto } from './dto/response/publisher-list-item.dto';
import type { PublisherStatsDto } from './dto/response/publisher-stats.dto';
import type { Publisher } from './entities/publisher.entity';
import type { PublisherForGame } from './publishers.types';

export function toPublisherListItemDto(
  publisher: Publisher,
): PublisherListItemDto {
  return {
    id: publisher.id,
    fullName: publisher.fullName,
    photo: publisher.photo,
    comment: publisher.comment,
    createdAt: publisher.createdAt.toISOString(),
    updatedAt: publisher.updatedAt.toISOString(),
  };
}

export function toPublisherDto(publisher: Publisher): PublisherDto {
  if (!publisher.games) throw new Error('Игры издателя не загружены');
  return {
    ...toPublisherListItemDto(publisher),
    games: publisher.games.map(toPublisherGameDto),
  };
}

export function toPublisherStatsDto(total: number): PublisherStatsDto {
  return { total };
}

export function toGamePublisherDto(
  publisher: PublisherForGame,
): GamePublisherDto {
  return {
    id: publisher.id,
    fullName: publisher.fullName,
    photo: publisher.photo,
    comment: publisher.comment,
    createdAt: publisher.createdAt.toISOString(),
    updatedAt: publisher.updatedAt.toISOString(),
  };
}
