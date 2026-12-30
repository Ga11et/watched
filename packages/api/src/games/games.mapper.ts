import type { DeveloperGameDto } from './dto/response/developer-game.dto';
import type { PublisherGameDto } from './dto/response/publisher-game.dto';
import type { GameForDeveloper, GameForPublisher } from './games.types';

// При чтении столбца date TypeORM уже возвращает календарную дату YYYY-MM-DD.
function calendarDate(value: string | Date | null): string | null {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

export function toPublisherGameDto(game: GameForPublisher): PublisherGameDto {
  return {
    id: game.id,
    title: game.title,
    completionDate: calendarDate(game.completionDate),
    playTimeHours: game.playTimeHours,
    comment: game.comment,
    rating: game.rating,
    cover: game.cover,
    createdAt: game.createdAt.toISOString(),
    updatedAt: game.updatedAt.toISOString(),
  };
}

export function toDeveloperGameDto(game: GameForDeveloper): DeveloperGameDto {
  return {
    id: game.id,
    title: game.title,
    completionDate: calendarDate(game.completionDate),
    playTimeHours: game.playTimeHours,
    comment: game.comment,
    rating: game.rating,
    cover: game.cover,
    createdAt: game.createdAt.toISOString(),
    updatedAt: game.updatedAt.toISOString(),
  };
}
