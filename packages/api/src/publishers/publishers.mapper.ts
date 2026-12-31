import { toPublisherGameDto } from '../games/games-for-companies.mapper';
import type { GamePublisherDto } from './dto/response/game-publisher.dto';
import type { PublisherDetailsDto } from './dto/response/publisher-details.dto';
import type { PublisherStatsDto } from './dto/response/publisher-stats.dto';
import type { PublisherDto } from './dto/response/publisher.dto';
import type { Publisher } from './entities/publisher.entity';
import type { PublisherForGame } from './publishers.types';

export function toPublisherDto(publisher: Publisher): PublisherDto {
  return {
    id: publisher.id,
    fullName: publisher.fullName,
    photo: publisher.photo,
    comment: publisher.comment,
    createdAt: publisher.createdAt.toISOString(),
    updatedAt: publisher.updatedAt.toISOString(),
  };
}

export function toPublisherDetailsDto(
  publisher: Publisher,
): PublisherDetailsDto {
  if (!publisher.games) throw new Error('Игры издателя не загружены');
  return {
    ...toPublisherDto(publisher),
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
