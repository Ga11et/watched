import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Game } from '../entities/game.entity';
import { GamesService } from '../games.service';
import type { CreateGameInput, CreateGameResult } from '../games.types';
import { CheckGameCompaniesQuery } from '../queries/check-game-companies.query';

@Injectable()
export class CreateGameAction {
  constructor(
    private readonly db: DataSource,
    private readonly games: GamesService,
    private readonly companies: CheckGameCompaniesQuery,
  ) {}

  async execute({
    cover,
    ...fields
  }: CreateGameInput): Promise<CreateGameResult> {
    let newCover: string | null = null;
    try {
      if (!fields.title?.trim()) {
        return {
          status: 'error',
          details: {
            code: 'invalid',
            violations: { title: 'Название обязательно' },
          },
          message: 'Произошла ошибка при создании игры',
        };
      }
      return await this.db.transaction(async (manager) => {
        const links = await this.companies.execute(fields, manager);
        if (links.status === 'error') {
          return {
            status: 'error',
            details: links.details,
            message: 'Произошла ошибка при создании игры',
          };
        }
        const game = new Game();
        game.title = fields.title;
        game.completionDate = fields.completionDate
          ? new Date(fields.completionDate)
          : new Date();
        game.playTimeHours = fields.playTimeHours ?? null;
        game.rating = fields.rating ?? null;
        game.comment = fields.comment ?? null;
        if (cover) newCover = await this.games.saveCover(cover);
        game.cover = newCover;
        const saved = await this.games.save(game, fields, manager);
        return { status: 'success', details: saved, message: 'Игра создана' };
      });
    } catch {
      if (newCover) {
        await this.games.removeCover(newCover).catch(() => undefined);
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось создать игру',
      };
    }
  }
}
