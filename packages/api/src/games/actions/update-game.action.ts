import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { GamesService } from '../games.service';
import type { UpdateGameInput, UpdateGameResult } from '../games.types';
import { CheckGameCompaniesQuery } from '../queries/check-game-companies.query';

@Injectable()
export class UpdateGameAction {
  constructor(
    private readonly db: DataSource,
    private readonly games: GamesService,
    private readonly companies: CheckGameCompaniesQuery,
  ) {}

  async execute({
    gameId,
    cover,
    removeCover,
    ...fields
  }: UpdateGameInput): Promise<UpdateGameResult> {
    let newCover: string | null = null;
    let previousCover: string | null = null;
    try {
      if (fields.title !== undefined && !fields.title?.trim()) {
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
        const game = await this.games.findByIdForUpdate(gameId, manager);
        if (!game) {
          return {
            status: 'error',
            details: { code: 'game_not_found' },
            message: `Игра с ID ${gameId} не найдена`,
          };
        }
        const links = await this.companies.execute(fields, manager);
        if (links.status === 'error') {
          return {
            status: 'error',
            details: links.details,
            message: 'Произошла ошибка при обновлении игры',
          };
        }

        if (fields.title !== undefined) game.title = fields.title;
        if (fields.completionDate) {
          game.completionDate = new Date(fields.completionDate);
        }
        if (fields.playTimeHours !== undefined) {
          game.playTimeHours = fields.playTimeHours;
        }
        if (fields.rating !== undefined) game.rating = fields.rating;
        if (fields.comment !== undefined) game.comment = fields.comment;
        if (cover || removeCover) {
          if (cover) newCover = await this.games.saveCover(cover);
          previousCover = game.cover;
          game.cover = newCover;
        }
        const saved = await this.games.save(game, fields, manager);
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
