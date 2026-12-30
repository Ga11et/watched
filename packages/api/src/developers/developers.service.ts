import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { EntityManager } from 'typeorm';
import { isUuid } from '../common/utils/uuid.util';
import type { UploadedFile } from '../files/files.types';
import { DevelopersRepository } from './developers.repository';
import type { ListDevelopersQueryDto } from './dto/query/list-developers-query.dto';
import type { DeveloperDetailsDto } from './dto/response/developer-details.dto';
import type { DeveloperDto } from './dto/response/developer.dto';
import type { DeveloperStatsDto } from './dto/response/developer-stats.dto';
import type { Developer } from './entities/developer.entity';

// В публичное имя попадают только расширения растровых изображений.
const extensions = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/gif', '.gif'],
  ['image/webp', '.webp'],
  ['image/avif', '.avif'],
]);

// PostgreSQL date загружается как YYYY-MM-DD, хотя Game объявляет Date.
function calendarDate(value: string | Date | null): string | null {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

@Injectable()
export class DevelopersService {
  constructor(private readonly developers: DevelopersRepository) {}

  private toDeveloperDto(developer: Developer): DeveloperDto {
    return {
      id: developer.id,
      fullName: developer.fullName,
      photo: developer.photo,
      comment: developer.comment,
      createdAt: developer.createdAt.toISOString(),
      updatedAt: developer.updatedAt.toISOString(),
    };
  }

  async findAll(query: ListDevelopersQueryDto): Promise<DeveloperDto[]> {
    const developers = await this.developers.findAll(query);
    return developers.map((developer) => this.toDeveloperDto(developer));
  }

  async getStats(): Promise<DeveloperStatsDto> {
    return { total: await this.developers.count() };
  }

  async findOne(
    id: string,
    manager?: EntityManager,
  ): Promise<DeveloperDetailsDto> {
    const developer = isUuid(id)
      ? await this.developers.findById(id, manager)
      : null;
    if (!developer) {
      throw new NotFoundException(`Разработчик с ID ${id} не найден`);
    }
    if (!developer.games) throw new Error('Игры разработчика не загружены');

    return {
      ...this.toDeveloperDto(developer),
      games: developer.games.map((game) => ({
        id: game.id,
        title: game.title,
        completionDate: calendarDate(game.completionDate),
        playTimeHours: game.playTimeHours,
        comment: game.comment,
        rating: game.rating,
        cover: game.cover,
        createdAt: game.createdAt.toISOString(),
        updatedAt: game.updatedAt.toISOString(),
      })),
    };
  }

  async findByIdForUpdate(
    id: string,
    manager: EntityManager,
  ): Promise<Developer | null> {
    if (!isUuid(id)) return null;
    return this.developers.findByIdForUpdate(id, manager);
  }

  async save(
    developer: Developer,
    manager: EntityManager,
  ): Promise<DeveloperDetailsDto> {
    const saved = await this.developers.save(developer, manager);
    return this.findOne(saved.id, manager);
  }

  remove(id: string, manager: EntityManager): Promise<void> {
    return this.developers.remove(id, manager);
  }

  async savePhoto({ path, contentType }: UploadedFile): Promise<string> {
    const name = randomUUID() + (extensions.get(contentType) ?? '.bin');
    const folder = join('uploads', 'developers');
    await mkdir(folder, { recursive: true });
    await copyFile(path, join(folder, name), constants.COPYFILE_EXCL);
    return `/uploads/developers/${name}`;
  }

  async removePhoto(photo: string): Promise<void> {
    if (!photo) {
      throw new TypeError('Не указан путь к удаляемому логотипу разработчика.');
    }

    const name = /^\/uploads\/developers\/([^/\\]+)$/.exec(photo)?.[1];
    if (!name || name === '.' || name === '..') {
      throw new Error(
        `Недопустимый путь к логотипу разработчика ${JSON.stringify(photo)}. Ожидается путь вида /uploads/developers/<имя файла>.`,
      );
    }
    await rm(join('uploads', 'developers', name), { force: true });
  }
}
