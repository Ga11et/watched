import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FilesService } from '../../files/files.service';
import { AuthorsService } from '../authors.service';
import type { AuthorWriteResult } from '../authors.types';
import type { CreateAuthorDto } from '../dto/body/create-author.dto';
import { Author } from '../entities/author.entity';
import {
  AuthorPhotoChange,
  PhotoUnavailableError,
} from './author-photo-change';

@Injectable()
export class CreateAuthorAction {
  constructor(
    private readonly db: DataSource,
    private readonly authors: AuthorsService,
    private readonly files: FilesService,
  ) {}

  async execute(
    ownerId: string,
    dto: CreateAuthorDto,
  ): Promise<AuthorWriteResult> {
    const photo = new AuthorPhotoChange(this.files, this.authors);
    try {
      const saved = await this.db.transaction(async (manager) => {
        const author = new Author();
        author.fullName = dto.fullName;
        author.comment = dto.comment ?? null;
        author.photo = null;

        if (dto.photoId != null) {
          await photo.apply(author, { ownerId, fileId: dto.photoId }, manager);
        }
        return this.authors.save(author, manager);
      });
      await photo.afterCommit();
      return { status: 'success', details: saved, message: 'Автор создан' };
    } catch (error: unknown) {
      await photo.afterRollback();
      if (error instanceof PhotoUnavailableError) {
        return {
          status: 'error',
          details: { code: 'photo_unavailable' },
          message: error.message,
        };
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось создать автора',
      };
    }
  }
}
