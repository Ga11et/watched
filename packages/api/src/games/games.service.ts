import { Injectable, NotFoundException } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { EntityManager } from 'typeorm';
import { PublicImageStore } from '../common/public-image.store';
import { isUuid } from '../common/utils/uuid.util';
import type { GameStatsDto } from './dto/response/game-stats.dto';
import type { GameDto } from './dto/response/game.dto';
import type { Game } from './entities/game.entity';
import { toGameDto, toGameStatsDto } from './games.mapper';
import { GamesRepository } from './games.repository';
import type { GameCompanies, GameCover } from './games.types';

@Injectable()
export class GamesService {
  private readonly images = new PublicImageStore('games');

  constructor(private readonly games: GamesRepository) {}

  async findAll(
    sortBy?: string,
    sortOrder?: 'ASC' | 'DESC',
    limit?: string,
  ): Promise<GameDto[]> {
    const games = await this.games.findAll(sortBy, sortOrder, limit);
    return games.map(toGameDto);
  }

  async findOne(id: string): Promise<GameDto> {
    const game = isUuid(id) ? await this.games.findById(id) : null;
    if (!game) throw new NotFoundException(`Игра с ID ${id} не найдена`);
    return toGameDto(game);
  }

  async getStats(): Promise<GameStatsDto> {
    return toGameStatsDto(await this.games.getStats());
  }

  async findByIdForUpdate(
    id: string,
    manager: EntityManager,
  ): Promise<Game | null> {
    if (!isUuid(id)) return null;
    return this.games.findByIdForUpdate(id, manager);
  }

  async save(
    game: Game,
    companies: GameCompanies,
    manager: EntityManager,
  ): Promise<GameDto> {
    const saved = await this.games.save(game, companies, manager);
    // В POST и PUT ответ при записи новой даты содержит полное время.
    return game.completionDate instanceof Date
      ? toGameDto({ ...saved, completionDate: game.completionDate })
      : toGameDto(saved);
  }

  remove(id: string, manager: EntityManager): Promise<void> {
    return this.games.remove(id, manager);
  }

  // У игр пока действует multipart и прежнее соглашение об именах файлов.
  async saveCover(cover: GameCover): Promise<string> {
    const name = `${Date.now()}-${basename(cover.originalName)}`;
    const folder = join('uploads', 'games');
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, name), cover.buffer, { flag: 'wx' });
    return `/uploads/games/${name}`;
  }

  async removeUnusedCover(cover: string): Promise<void> {
    if (!(await this.games.isCoverInUse(cover))) {
      await this.images.remove(cover);
    }
  }

  removeCover(cover: string): Promise<void> {
    return this.images.remove(cover);
  }
}
