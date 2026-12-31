import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuthorsService } from '../authors.service';
import type { DeleteAuthorInput, DeleteAuthorResult } from '../authors.types';

@Injectable()
export class DeleteAuthorAction {
  constructor(
    private readonly db: DataSource,
    private readonly authors: AuthorsService,
  ) {}

  async execute({ authorId }: DeleteAuthorInput): Promise<DeleteAuthorResult> {
    let photoToRemove: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        const author = await this.authors.findByIdForUpdate(authorId, manager);
        if (!author) {
          return {
            status: 'error',
            details: { code: 'author_not_found' },
            message: `Автор с ID ${authorId} не найден`,
          };
        }

        await this.authors.remove(author.id, manager);
        photoToRemove = author.photo;
        return { status: 'success', details: [], message: 'Автор удалён' };
      });
    } catch {
      // При откате автор сохраняет фотографию.
      photoToRemove = null;
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось удалить автора',
      };
    } finally {
      if (photoToRemove !== null) {
        await this.authors
          .removeUnusedPhoto(photoToRemove)
          .catch(() => undefined);
      }
    }
  }
}
