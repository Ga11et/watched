import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { EntityManager } from 'typeorm';
import { isUuid } from '../common/utils/uuid.util';
import type { UploadedFile } from '../files/files.types';
import { DirectorsRepository } from './directors.repository';
import type { ListDirectorsQueryDto } from './dto/query/list-directors-query.dto';
import type { DirectorDto } from './dto/response/director.dto';
import type { DirectorStatsDto } from './dto/response/director-stats.dto';
import type { Director } from './entities/director.entity';

// В публичное имя попадают только расширения растровых изображений.
const extensions = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/gif', '.gif'],
  ['image/webp', '.webp'],
  ['image/avif', '.avif'],
]);

@Injectable()
export class DirectorsService {
  constructor(private readonly directors: DirectorsRepository) {}

  private toDirectorDto(director: Director): DirectorDto {
    return {
      id: director.id,
      fullName: director.fullName,
      photo: director.photo,
      comment: director.comment,
      createdAt: director.createdAt.toISOString(),
      updatedAt: director.updatedAt.toISOString(),
    };
  }

  async findAll(query: ListDirectorsQueryDto): Promise<DirectorDto[]> {
    const directors = await this.directors.findAll(query);
    return directors.map((director) => this.toDirectorDto(director));
  }

  async getStats(): Promise<DirectorStatsDto> {
    return { total: await this.directors.count() };
  }

  async findOne(id: string): Promise<DirectorDto> {
    const director = isUuid(id) ? await this.directors.findById(id) : null;
    if (!director) throw new NotFoundException(`Режиссёр с ID ${id} не найден`);
    return this.toDirectorDto(director);
  }

  async findByIdForUpdate(
    id: string,
    manager: EntityManager,
  ): Promise<Director | null> {
    if (!isUuid(id)) return null;
    return this.directors.findByIdForUpdate(id, manager);
  }

  allExistForUpdate(
    ids: readonly string[],
    manager: EntityManager,
  ): Promise<boolean> {
    return this.directors.allExistForUpdate(ids, manager);
  }

  async save(director: Director, manager: EntityManager): Promise<DirectorDto> {
    return this.toDirectorDto(await this.directors.save(director, manager));
  }

  remove(id: string, manager: EntityManager): Promise<void> {
    return this.directors.remove(id, manager);
  }

  async savePhoto({ path, contentType }: UploadedFile): Promise<string> {
    const name = randomUUID() + (extensions.get(contentType) ?? '.bin');
    const folder = join('uploads', 'directors');
    await mkdir(folder, { recursive: true });
    await copyFile(path, join(folder, name), constants.COPYFILE_EXCL);
    return `/uploads/directors/${name}`;
  }

  async removePhoto(photo: string): Promise<void> {
    if (!photo) {
      throw new TypeError('Не указан путь к удаляемой фотографии режиссёра.');
    }

    const name = /^\/uploads\/directors\/([^/\\]+)$/.exec(photo)?.[1];
    if (!name || name === '.' || name === '..') {
      throw new Error(
        `Недопустимый путь к фотографии режиссёра ${JSON.stringify(photo)}. Ожидается путь вида /uploads/directors/<имя файла>.`,
      );
    }
    await rm(join('uploads', 'directors', name), { force: true });
  }
}
