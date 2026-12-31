import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { UpdateGameDto } from '../dto/update-game.dto';
import { GamesService } from '../games.service';
import type { UpdateGameResult } from '../games.types';
import { CheckGameCompaniesQuery } from '../queries/check-game-companies.query';

@Injectable()
export class UpdateGameAction {
  constructor(
    private readonly db: DataSource,
    private readonly games: GamesService,
    private readonly companies: CheckGameCompaniesQuery,
  ) {}

  async execute(
    id: string,
    dto: Readonly<UpdateGameDto>,
    cover?: Express.Multer.File,
  ): Promise<UpdateGameResult> {
    let newCover: string | null = null;
    let previousCover: string | null = null;
    try {
      if (dto.title !== undefined && !dto.title?.trim()) {
        return {
          status: 'error',
          details: {
            code: 'invalid',
            violations: { title: 'Название не может быть пустым' },
          },
          message: 'Произошла ошибка при обновлении игры',
        };
      }
      return await this.db.transaction(async (manager) => {
        const game = await this.games.findByIdForUpdate(id, manager);
        if (!game) {
          return {
            status: 'error',
            details: { code: 'game_not_found' },
            message: `Игра с ID ${id} не найдена`,
          };
        }
        const links = await this.companies.execute(dto, manager);
        if (links.status === 'error') {
          return {
            status: 'error',
            details: links.details,
            message: 'Произошла ошибка при обновлении игры',
          };
        }

        if (dto.title !== undefined) game.title = dto.title;
        if (dto.completionDate) {
          game.completionDate = new Date(dto.completionDate);
        }
        if (dto.playTimeHours !== undefined) {
          game.playTimeHours = dto.playTimeHours;
        }
        if (dto.rating !== undefined) game.rating = dto.rating;
        if (dto.comment !== undefined) game.comment = dto.comment;
        if (cover || dto.removeCover) {
          if (cover) newCover = await this.games.saveCover(cover);
          previousCover = game.cover;
          game.cover = newCover;
        }
        const saved = await this.games.save(game, dto, manager);
        return { status: 'success', details: saved, message: 'Игра обновлена' };
      });
    } catch {
      previousCover = null;
      if (newCover) {
        await this.games.removeCover(newCover).catch(() => undefined);
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось обновить игру',
      };
    } finally {
      if (previousCover) {
        await this.games
          .removeUnusedCover(previousCover)
          .catch(() => undefined);
      }
    }
  }
}
