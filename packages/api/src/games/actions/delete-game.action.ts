import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { GamesService } from '../games.service';
import type { DeleteGameResult } from '../games.types';

@Injectable()
export class DeleteGameAction {
  constructor(
    private readonly db: DataSource,
    private readonly games: GamesService,
  ) {}

  async execute(id: string): Promise<DeleteGameResult> {
    let coverToRemove: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        const game = await this.games.findByIdForUpdate(id, manager);
        if (!game) {
          return {
            status: 'error',
            details: { code: 'game_not_found' },
            message: `Игра с ID ${id} не найдена`,
          };
        }
        await this.games.remove(id, manager);
        coverToRemove = game.cover;
        return { status: 'success', details: [], message: 'Игра удалена' };
      });
    } catch {
      coverToRemove = null;
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось удалить игру',
      };
    } finally {
      if (coverToRemove) {
        await this.games
          .removeUnusedCover(coverToRemove)
          .catch(() => undefined);
      }
    }
  }
}
