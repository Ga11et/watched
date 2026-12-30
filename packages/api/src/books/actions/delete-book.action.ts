import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BookInUseError, BookNotFoundError } from '../books.errors';
import { BooksService } from '../books.service';
import type { DeleteBookResult } from '../books.types';

@Injectable()
export class DeleteBookAction {
  constructor(
    private readonly db: DataSource,
    private readonly books: BooksService,
  ) {}

  async execute(id: string): Promise<DeleteBookResult> {
    try {
      const { cover } = await this.db.transaction((manager) =>
        this.books.remove(id, manager),
      );
      if (cover !== null) {
        await this.books.removeUnusedCover(cover).catch(() => undefined);
      }
      return { status: 'success', details: [], message: 'Книга удалена' };
    } catch (error: unknown) {
      if (error instanceof BookNotFoundError) {
        return {
          status: 'error',
          details: { code: 'book_not_found' },
          message: error.message,
        };
      }
      if (error instanceof BookInUseError) {
        return {
          status: 'error',
          details: { code: 'book_in_use' },
          message: 'Книга используется в пользовательских списках',
        };
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось удалить книгу',
      };
    }
  }
}
