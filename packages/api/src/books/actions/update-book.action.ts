import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuthorsService } from '../../authors/authors.service';
import { FilesService } from '../../files/files.service';
import type { UploadedFile } from '../../files/files.types';
import { BookNotFoundError, BookReferenceError } from '../books.errors';
import { BooksService } from '../books.service';
import type { UpdateBookResult } from '../books.types';
import type { UpdateBookDto } from '../dto/body/update-book.dto';

@Injectable()
export class UpdateBookAction {
  constructor(
    private readonly db: DataSource,
    private readonly books: BooksService,
    private readonly authors: AuthorsService,
    private readonly files: FilesService,
  ) {}

  async execute(
    ids: { readonly ownerId: string; readonly bookId: string },
    dto: UpdateBookDto,
  ): Promise<UpdateBookResult> {
    let upload: UploadedFile | null = null;
    let newCover: string | null = null;
    let previousCover: string | null = null;
    try {
      const saved = await this.db.transaction(async (manager) => {
        const book = await this.books.findByIdForUpdate(ids.bookId, manager);

        if (dto.authorIds?.length) {
          const missing = await this.authors.findMissingIdsForUpdate(
            dto.authorIds,
            manager,
          );
          if (missing.length) {
            throw new BookReferenceError(
              'authors_not_found',
              `Авторы не найдены: ${missing.join(', ')}`,
            );
          }
        }

        if (dto.coverId !== undefined) {
          if (dto.coverId !== null) {
            upload = await this.files.take(
              { ownerId: ids.ownerId, fileId: dto.coverId },
              manager,
            );
            if (!upload) {
              throw new BookReferenceError(
                'cover_unavailable',
                'Обложка недоступна',
              );
            }
            newCover = await this.books.saveCover(upload);
          }
          previousCover = book.cover;
          book.cover = newCover;
        }

        if (dto.title !== undefined) book.title = dto.title;
        if (dto.genre !== undefined) book.genre = dto.genre;
        if (dto.pageCount !== undefined) book.pageCount = dto.pageCount;
        if (dto.publishYear !== undefined) book.publishYear = dto.publishYear;
        book.updatedAt = new Date(
          Math.max(Date.now(), book.updatedAt.getTime() + 1),
        );
        return this.books.save(book, dto.authorIds, manager);
      });
      return { status: 'success', details: saved, message: 'Книга обновлена' };
    } catch (error: unknown) {
      // После отката нужны и временная загрузка, и прежняя обложка.
      upload = null;
      previousCover = null;
      if (newCover) {
        await this.books.removeCover(newCover).catch(() => undefined);
      }
      if (error instanceof BookNotFoundError) {
        return {
          status: 'error',
          details: { code: 'book_not_found' },
          message: error.message,
        };
      }
      if (error instanceof BookReferenceError) {
        return {
          status: 'error',
          details: { code: error.code },
          message: error.message,
        };
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось обновить книгу',
      };
    } finally {
      if (upload) {
        await this.files.removeFile(upload).catch(() => undefined);
      }
      if (previousCover !== null) {
        await this.books
          .removeUnusedCover(previousCover)
          .catch(() => undefined);
      }
    }
  }
}
