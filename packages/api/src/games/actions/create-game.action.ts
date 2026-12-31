import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { CreateGameDto } from '../dto/create-game.dto';
import { Game } from '../entities/game.entity';
import { GamesService } from '../games.service';
import type { CreateGameResult } from '../games.types';
import { CheckGameCompaniesQuery } from '../queries/check-game-companies.query';

@Injectable()
export class CreateGameAction {
  constructor(
    private readonly db: DataSource,
    private readonly games: GamesService,
    private readonly companies: CheckGameCompaniesQuery,
  ) {}

  async execute(
    dto: Readonly<CreateGameDto>,
    cover?: Express.Multer.File,
  ): Promise<CreateGameResult> {
    let newCover: string | null = null;
    try {
      if (!dto.title?.trim()) {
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
        const links = await this.companies.execute(dto, manager);
        if (links.status === 'error') {
          return {
            status: 'error',
            details: links.details,
            message: 'Произошла ошибка при создании игры',
          };
        }
        const game = new Game();
        game.title = dto.title;
        game.completionDate = dto.completionDate
          ? new Date(dto.completionDate)
          : new Date();
        game.playTimeHours = dto.playTimeHours ?? null;
        game.rating = dto.rating ?? null;
        game.comment = dto.comment ?? null;
        if (cover) newCover = await this.games.saveCover(cover);
        game.cover = newCover;
        const saved = await this.games.save(game, dto, manager);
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
