import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { DataSource, type EntityManager } from 'typeorm';
import { isUuid } from '../common/utils/uuid.util';
import type { UploadedFile } from '../files/files.types';
import { AuthorsRepository } from './authors.repository';
import type { CreateAuthorDto } from './dto/body/create-author.dto';
import type { UpdateAuthorDto } from './dto/body/update-author.dto';
import type { ListAuthorsQueryDto } from './dto/query/list-authors-query.dto';
import type { AuthorDto } from './dto/response/author.dto';
import type { AuthorStatsDto } from './dto/response/author-stats.dto';
import { Author } from './entities/author.entity';

// В публичное имя попадают только расширения растровых изображений.
const extensions = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/gif', '.gif'],
  ['image/webp', '.webp'],
  ['image/avif', '.avif'],
]);

@Injectable()
export class AuthorsService {
  private readonly logger = new Logger(AuthorsService.name);

  constructor(
    private readonly authors: AuthorsRepository,
    private readonly db: DataSource,
  ) {}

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
    return this.toAuthorDto(this.requireAuthor(id, author));
  }

  private requireAuthor(id: string, author: Author | null): Author {
    if (!author) throw new NotFoundException(`Автор с ID ${id} не найден`);
    return author;
  }

  private async requireAuthorForUpdate(
    id: string,
    manager: EntityManager,
  ): Promise<Author> {
    const author = isUuid(id)
      ? await this.authors.findByForUpdate(id, manager)
      : null;
    return this.requireAuthor(id, author);
  }

  create(dto: CreateAuthorDto): Author {
    const author = new Author();
    author.fullName = dto.fullName;
    author.comment = dto.comment ?? null;
    author.photo = null;
    return author;
  }

  async prepareUpdate(
    id: string,
    dto: UpdateAuthorDto,
    manager: EntityManager,
  ): Promise<{ author: Author; changed: boolean }> {
    const author = await this.requireAuthorForUpdate(id, manager);
    const changed =
      (dto.fullName !== undefined && dto.fullName !== author.fullName) ||
      (dto.comment !== undefined && dto.comment !== author.comment) ||
      (dto.photoId !== undefined &&
        (dto.photoId !== null || author.photo !== null));
    if (!changed) return { author, changed };

    if (dto.fullName !== undefined) author.fullName = dto.fullName;
    if (dto.comment !== undefined) author.comment = dto.comment;
    author.updatedAt = new Date();
    return { author, changed };
  }

  async save(author: Author, manager: EntityManager): Promise<AuthorDto> {
    return this.toAuthorDto(await this.authors.save(author, manager));
  }

  async remove(id: string): Promise<void> {
    const photo = await this.db.transaction(async (manager) => {
      const author = await this.requireAuthorForUpdate(id, manager);
      await this.authors.remove(author.id, manager);
      return author.photo;
    });
    await this.removeUnusedPhoto(photo);
  }

  async savePhoto({ path, contentType }: UploadedFile): Promise<string | null> {
    const name = randomUUID() + (extensions.get(contentType) ?? '.bin');
    const folder = join('uploads', 'authors');
    await mkdir(folder, { recursive: true });
    try {
      await copyFile(path, join(folder, name), constants.COPYFILE_EXCL);
      return `/uploads/authors/${name}`;
    } catch (error: unknown) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        return null;
      }
      throw error;
    }
  }

  async removeUnusedPhoto(photo: string | null): Promise<void> {
    if (!photo || !/^\/uploads\/authors\/[^/\\]+$/.test(photo)) return;
    try {
      if (!(await this.authors.usesPhoto(photo))) {
        await rm(join(process.cwd(), photo), { force: true });
      }
    } catch (error: unknown) {
      this.logger.warn(
        'Не удалось удалить неиспользуемую фотографию автора',
        error,
      );
    }
  }
}
