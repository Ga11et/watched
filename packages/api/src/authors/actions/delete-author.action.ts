import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuthorsService } from '../authors.service';
import type { AuthorWriteResult } from '../authors.types';

@Injectable()
export class DeleteAuthorAction {
  private readonly logger = new Logger(DeleteAuthorAction.name);

  constructor(
    private readonly db: DataSource,
    private readonly authors: AuthorsService,
  ) {}

  async execute(id: string): Promise<AuthorWriteResult<readonly []>> {
    try {
      const deleted = await this.db.transaction(async (manager) => {
        const author = await this.authors.findByIdForUpdate(id, manager);
        if (!author) return null;

        await this.authors.remove(author.id, manager);
        return author;
      });

      if (!deleted) {
        return {
          status: 'error',
          details: { code: 'author_not_found' },
          message: `Автор с ID ${id} не найден`,
        };
      }

      if (deleted.photo !== null) {
        await this.authors
          .removePhoto(deleted.photo)
          .catch((error: unknown) => this.logger.warn(error));
      }
      return { status: 'success', details: [], message: 'Автор удалён' };
    } catch {
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось удалить автора',
      };
    }
  }
}
