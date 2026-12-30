import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { EntityManager } from 'typeorm';
import { isUuid } from '../common/utils/uuid.util';
import type { UploadedFile } from '../files/files.types';
import { BookInUseError, BookNotFoundError } from './books.errors';
import { BooksRepository } from './books.repository';
import type { ListBooksQueryDto } from './dto/query/list-books-query.dto';
import type { BookDto } from './dto/response/book.dto';
import type { BookStatsDto } from './dto/response/book-stats.dto';
import type { Book } from './entities/book.entity';

// В публичное имя попадают только расширения растровых изображений.
const extensions = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/gif', '.gif'],
  ['image/webp', '.webp'],
  ['image/avif', '.avif'],
]);

@Injectable()
export class BooksService {
  constructor(private readonly books: BooksRepository) {}

  private toBookDto(book: Book): BookDto {
    return {
      id: book.id,
      title: book.title,
      genre: book.genre,
      pageCount: book.pageCount,
      publishYear: book.publishYear,
      cover: book.cover,
      authors: (book.authors ?? []).map((author) => ({
        id: author.id,
        fullName: author.fullName,
        photo: author.photo,
        comment: author.comment,
        createdAt: author.createdAt.toISOString(),
        updatedAt: author.updatedAt.toISOString(),
      })),
      createdAt: book.createdAt.toISOString(),
      updatedAt: book.updatedAt.toISOString(),
    };
  }

  async findAll(query: ListBooksQueryDto): Promise<BookDto[]> {
    const books = await this.books.findAll(query);
    return books.map((book) => this.toBookDto(book));
  }

  async getStats(): Promise<BookStatsDto> {
    const { total, thisMonth } = await this.books.getStats();
    return { total, thisMonth };
  }

  async findOne(id: string): Promise<BookDto> {
    const book = isUuid(id) ? await this.books.findById(id) : null;
    if (!book) throw new NotFoundException(`Книга с ID ${id} не найдена`);
    return this.toBookDto(book);
  }

  async findByIdForUpdate(id: string, manager: EntityManager): Promise<Book> {
    const book = isUuid(id)
      ? await this.books.findByIdForUpdate(id, manager)
      : null;
    if (!book) throw new BookNotFoundError(id);
    return book;
  }

  async save(
    book: Book,
    authorIds: readonly string[] | undefined,
    manager: EntityManager,
  ): Promise<BookDto> {
    return this.toBookDto(await this.books.save(book, authorIds, manager));
  }

  async remove(
    id: string,
    manager: EntityManager,
  ): Promise<Pick<Book, 'cover'>> {
    if (!isUuid(id)) throw new BookNotFoundError(id);
    const removal = await this.books.remove(id, manager);
    if (removal.kind === 'missing') throw new BookNotFoundError(id);
    if (removal.kind === 'in_use') throw new BookInUseError();
    return { cover: removal.cover };
  }

  async saveCover({ path, contentType }: UploadedFile): Promise<string> {
    const name = randomUUID() + (extensions.get(contentType) ?? '.bin');
    const folder = join('uploads', 'books');
    await mkdir(folder, { recursive: true });
    await copyFile(path, join(folder, name), constants.COPYFILE_EXCL);
    return `/uploads/books/${name}`;
  }

  async removeUnusedCover(cover: string): Promise<void> {
    if (!(await this.books.isCoverUsed(cover))) {
      await this.removeCover(cover);
    }
  }

  async removeCover(cover: string): Promise<void> {
    const name = /^\/uploads\/books\/([^/\\]+)$/.exec(cover)?.[1];
    if (!name || name === '.' || name === '..') return;
    await rm(join('uploads', 'books', name), { force: true });
  }
}
