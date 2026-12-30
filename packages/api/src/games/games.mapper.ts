import type { PublisherGameDto } from './dto/response/publisher-game.dto';
import type { GameForPublisher } from './games.types';

export function toPublisherGameDto(game: GameForPublisher): PublisherGameDto {
  // При чтении столбца date TypeORM уже возвращает календарную дату YYYY-MM-DD.
  const { completionDate } = game;
  return {
    id: game.id,
    title: game.title,
    completionDate:
      completionDate instanceof Date
        ? completionDate.toISOString().slice(0, 10)
        : completionDate,
    playTimeHours: game.playTimeHours,
    comment: game.comment,
    rating: game.rating,
    cover: game.cover,
    createdAt: game.createdAt.toISOString(),
    updatedAt: game.updatedAt.toISOString(),
  };
}
