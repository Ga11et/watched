import { Logger } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { FilesService } from '../../files/files.service';
import type { UploadedFile, UploadRef } from '../../files/files.types';
import type { AuthorsService } from '../authors.service';
import type { Author } from '../entities/author.entity';

export class PhotoUnavailableError extends Error {}

// Один экземпляр хранит пути только на время одной транзакции.
export class AuthorPhotoChange {
  private upload: UploadedFile | null = null;
  private copy: string | null = null;
  private previous: string | null = null;

  constructor(
    private readonly files: FilesService,
    private readonly authors: AuthorsService,
  ) {}

  async apply(
    author: Author,
    ref: UploadRef | null,
    manager: EntityManager,
  ): Promise<void> {
    this.previous = author.photo;
    if (ref) {
      this.upload = await this.files.take(ref, manager);
      if (this.upload) this.copy = await this.authors.savePhoto(this.upload);
      if (!this.copy) throw new PhotoUnavailableError('Фотография недоступна');
    }
    author.photo = this.copy;
  }

  async afterCommit(): Promise<void> {
    const { upload, previous } = this;
    if (upload) await this.cleanup(() => this.files.removeFile(upload));
    if (previous)
      await this.cleanup(() => this.authors.removeUnusedPhoto(previous));
  }

  async afterRollback(): Promise<void> {
    if (this.copy)
      await this.cleanup(() => this.authors.removeUnusedPhoto(this.copy));
  }

  private async cleanup(remove: () => Promise<void>): Promise<void> {
    try {
      await remove();
    } catch (error: unknown) {
      Logger.warn(
        'Не удалось завершить очистку фотографии автора',
        error,
        AuthorPhotoChange.name,
      );
    }
  }
}
