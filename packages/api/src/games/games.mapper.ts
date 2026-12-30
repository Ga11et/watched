import type { GameDto } from './dto/response/game.dto';
import type { Game } from './entities/game.entity';

// TypeORM читает столбец date как YYYY-MM-DD, хотя в Game объявлен Date.
function calendarDate(value: string | Date | null): string | null {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

export function toGameDto(game: Readonly<Pick<Game, keyof GameDto>>): GameDto {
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
