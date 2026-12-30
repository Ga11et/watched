import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { EntityManager } from 'typeorm';
import { isUuid } from '../common/utils/uuid.util';
import type { UploadedFile } from '../files/files.types';
import { AuthorsRepository } from './authors.repository';
import type { ListAuthorsQueryDto } from './dto/query/list-authors-query.dto';
import type { AuthorDto } from './dto/response/author.dto';
import type { AuthorStatsDto } from './dto/response/author-stats.dto';
import type { Author } from './entities/author.entity';

// В публичное имя попадают только расширения растровых изображений.
const extensions = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/gif', '.gif'],
  ['image/webp', '.webp'],
  ['image/avif', '.avif'],
]);

export class PhotoUnavailableError extends Error {
  constructor() {
    super('Фотография недоступна');
  }
}

@Injectable()
export class AuthorsService {
  constructor(private readonly authors: AuthorsRepository) {}

  toAuthorDto(author: Author): AuthorDto {
    return {
      id: author.id,
      fullName: author.fullName,
      photo: author.photo,
      comment: author.comment,
      createdAt: author.createdAt.toISOString(),
      updatedAt: author.updatedAt.toISOString(),
    };
  }

  async findAll(query: ListAuthorsQueryDto): Promise<AuthorDto[]> {
    const authors = await this.authors.findAll(query);
    return authors.map((author) => this.toAuthorDto(author));
  }

  async getStats(): Promise<AuthorStatsDto> {
    return { total: await this.authors.count() };
  }

  async findOne(id: string): Promise<AuthorDto> {
    const author = isUuid(id) ? await this.authors.findById(id) : null;
    if (!author) throw new NotFoundException(`Автор с ID ${id} не найден`);
    return this.toAuthorDto(author);
  }

  async findByIdForUpdate(
    id: string,
    manager: EntityManager,
  ): Promise<Author | null> {
    if (!isUuid(id)) return null;
    return this.authors.findByIdForUpdate(id, manager);
  }

  async save(author: Author, manager: EntityManager): Promise<AuthorDto> {
    return this.toAuthorDto(await this.authors.save(author, manager));
  }

  remove(id: string, manager: EntityManager): Promise<void> {
    return this.authors.remove(id, manager);
  }

  async savePhoto({ path, contentType }: UploadedFile): Promise<string> {
    const name = randomUUID() + (extensions.get(contentType) ?? '.bin');
    const folder = join('uploads', 'authors');
    await mkdir(folder, { recursive: true });
    try {
      await copyFile(path, join(folder, name), constants.COPYFILE_EXCL);
      return `/uploads/authors/${name}`;
    } catch (error: unknown) {
      const hasCode =
        typeof error === 'object' && error !== null && 'code' in error;
      if (hasCode && error.code === 'ENOENT') throw new PhotoUnavailableError();
      throw error;
    }
  }

  async removePhoto(photo: string): Promise<void> {
    if (!photo) {
      throw new TypeError('Не указан путь к удаляемой фотографии автора.');
    }

    const name = /^\/uploads\/authors\/([^/\\]+)$/.exec(photo)?.[1];
    if (!name || name === '.' || name === '..') {
      throw new Error(
        `Недопустимый путь к фотографии автора ${JSON.stringify(photo)}. Ожидается путь вида /uploads/authors/<имя файла>.`,
      );
    }
    await rm(join('uploads', 'authors', name), { force: true });
  }

  static logPhotoCleanupError(this: void, error: unknown): void {
    Logger.warn(
      'Не удалось удалить фотографию автора',
      error,
      AuthorsService.name,
    );
  }
}
