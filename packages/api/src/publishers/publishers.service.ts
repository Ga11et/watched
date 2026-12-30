import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { EntityManager } from 'typeorm';
import { isUuid } from '../common/utils/uuid.util';
import type { UploadedFile } from '../files/files.types';
import { PublishersRepository } from './publishers.repository';
import type { ListPublishersQueryDto } from './dto/query/list-publishers-query.dto';
import type { PublisherDetailsDto } from './dto/response/publisher-details.dto';
import type { PublisherDto } from './dto/response/publisher.dto';
import type { PublisherStatsDto } from './dto/response/publisher-stats.dto';
import type { Publisher } from './entities/publisher.entity';

// В публичное имя попадают только расширения растровых изображений.
const extensions = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/gif', '.gif'],
  ['image/webp', '.webp'],
  ['image/avif', '.avif'],
]);

// Для столбца date TypeORM возвращает строку YYYY-MM-DD, хотя в Game объявлен Date.
function calendarDate(value: string | Date | null): string | null {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

@Injectable()
export class PublishersService {
  constructor(private readonly publishers: PublishersRepository) {}

  private toPublisherDto(publisher: Publisher): PublisherDto {
    return {
      id: publisher.id,
      fullName: publisher.fullName,
      photo: publisher.photo,
      comment: publisher.comment,
      createdAt: publisher.createdAt.toISOString(),
      updatedAt: publisher.updatedAt.toISOString(),
    };
  }

  async findAll(query: ListPublishersQueryDto): Promise<PublisherDto[]> {
    const publishers = await this.publishers.findAll(query);
    return publishers.map((publisher) => this.toPublisherDto(publisher));
  }

  async getStats(): Promise<PublisherStatsDto> {
    return { total: await this.publishers.count() };
  }

  async findOne(
    id: string,
    manager?: EntityManager,
  ): Promise<PublisherDetailsDto> {
    const publisher = isUuid(id)
      ? await this.publishers.findById(id, manager)
      : null;
    if (!publisher) {
      throw new NotFoundException(`Издатель с ID ${id} не найден`);
    }
    if (!publisher.games) throw new Error('Не загружены игры издателя');

    return {
      ...this.toPublisherDto(publisher),
      games: publisher.games.map((game) => ({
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
  ): Promise<Publisher | null> {
    if (!isUuid(id)) return null;
    return this.publishers.findByIdForUpdate(id, manager);
  }

  async save(
    publisher: Publisher,
    manager: EntityManager,
  ): Promise<PublisherDetailsDto> {
    // Игры загружаем только для ответа, чтобы save не менял связи.
    const saved = await this.publishers.save(publisher, manager);
    return this.findOne(saved.id, manager);
  }

  remove(id: string, manager: EntityManager): Promise<void> {
    return this.publishers.remove(id, manager);
  }

  async savePhoto({ path, contentType }: UploadedFile): Promise<string> {
    const name = randomUUID() + (extensions.get(contentType) ?? '.bin');
    const folder = join('uploads', 'publishers');
    await mkdir(folder, { recursive: true });
    await copyFile(path, join(folder, name), constants.COPYFILE_EXCL);
    return `/uploads/publishers/${name}`;
  }

  async removePhoto(photo: string): Promise<void> {
    if (!photo) {
      throw new TypeError('Не указан путь к удаляемому логотипу издателя.');
    }

    const name = /^\/uploads\/publishers\/([^/\\]+)$/.exec(photo)?.[1];
    if (!name || name === '.' || name === '..') {
      throw new Error(
        `Недопустимый путь к логотипу издателя ${JSON.stringify(photo)}. Ожидается путь вида /uploads/publishers/<имя файла>.`,
      );
    }
    await rm(join('uploads', 'publishers', name), { force: true });
  }
}
