import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BookInUseError } from '../books.errors';
import { BooksService } from '../books.service';
import type { DeleteBookInput, DeleteBookResult } from '../books.types';

@Injectable()
export class DeleteBookAction {
  constructor(
    private readonly db: DataSource,
    private readonly books: BooksService,
  ) {}

  async execute({ bookId }: DeleteBookInput): Promise<DeleteBookResult> {
    let coverToRemove: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        const removed = await this.books.remove(bookId, manager);
        if (!removed) {
          return {
            status: 'error',
            details: { code: 'book_not_found' },
            message: `Книга с ID ${bookId} не найдена`,
          };
        }
        coverToRemove = removed.cover;
        return { status: 'success', details: [], message: 'Книга удалена' };
      });
    } catch (error: unknown) {
      coverToRemove = null;
      if (error instanceof BookInUseError) {
        return {
          status: 'error',
          details: { code: 'book_in_use' },
          message: error.message,
        };
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось удалить книгу',
      };
    } finally {
      if (coverToRemove !== null) {
        await this.books
          .removeUnusedCover(coverToRemove)
          .catch(() => undefined);
      }
    }
  }
}
