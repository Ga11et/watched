import { Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { PublicImageStore } from '../common/public-image.store';
import { isUuid } from '../common/utils/uuid.util';
import type { UploadedFile } from '../files/files.types';
import { AuthorsNotFoundError, BookInUseError } from './books.errors';
import { toBookDto, toBookStatsDto } from './books.mapper';
import { BooksRepository } from './books.repository';
import type { RemovedBook } from './books.types';
import type { ListBooksQueryDto } from './dto/query/list-books-query.dto';
import type { BookDto } from './dto/response/book.dto';
import type { BookStatsDto } from './dto/response/book-stats.dto';
import type { Book } from './entities/book.entity';

@Injectable()
export class BooksService {
  private readonly images = new PublicImageStore('books');

  constructor(private readonly books: BooksRepository) {}

  async findAll(query: ListBooksQueryDto): Promise<BookDto[]> {
    const books = await this.books.findAll(query);
    return books.map(toBookDto);
  }

  async getStats(): Promise<BookStatsDto> {
    return toBookStatsDto(await this.books.getStats());
  }

  async findOne(id: string): Promise<BookDto> {
    const book = isUuid(id) ? await this.books.findById(id) : null;
    if (!book) throw new NotFoundException(`Книга с ID ${id} не найдена`);
    return toBookDto(book);
  }

  async findByIdForUpdate(
    id: string,
    manager: EntityManager,
  ): Promise<Book | null> {
    if (!isUuid(id)) return null;
    return this.books.findByIdForUpdate(id, manager);
  }

  async save(
    book: Book,
    authorIds: readonly string[] | undefined,
    manager: EntityManager,
  ): Promise<BookDto> {
    const saved = await this.books.save(book, authorIds, manager);
    if (!saved) throw new AuthorsNotFoundError();
    return toBookDto(saved);
  }

  // Отложенный внешний ключ может сработать уже при COMMIT.
  isMissingAuthorError(error: unknown): boolean {
    return (
      error instanceof AuthorsNotFoundError ||
      this.books.isAuthorConflict(error)
    );
  }

  async remove(
    id: string,
    manager: EntityManager,
  ): Promise<RemovedBook | null> {
    if (!isUuid(id)) return null;
    const removed = await this.books.remove(id, manager);
    if (removed === 'in_use') {
      throw new BookInUseError('Книга используется в пользовательских списках');
    }
    return removed;
  }

  saveCover(file: UploadedFile): Promise<string> {
    return this.images.save(file);
  }

  async removeUnusedCover(cover: string): Promise<void> {
    if (!(await this.books.isCoverInUse(cover))) {
      await this.removeCover(cover);
    }
  }

  removeCover(cover: string): Promise<void> {
    return this.images.remove(cover);
  }
}
