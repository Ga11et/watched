import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FileAttachmentsService } from '../../files/file-attachments.service';
import type { UploadedFile } from '../../files/files.types';
import { BooksService } from '../books.service';
import type { UpdateBookInput, UpdateBookResult } from '../books.types';

@Injectable()
export class UpdateBookAction {
  constructor(
    private readonly db: DataSource,
    private readonly books: BooksService,
    private readonly files: FileAttachmentsService,
  ) {}

  async execute(input: UpdateBookInput): Promise<UpdateBookResult> {
    let upload: UploadedFile | null = null;
    let newCover: string | null = null;
    let previousCover: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        const { bookId } = input;
        const book = await this.books.findByIdForUpdate(bookId, manager);
        if (!book) {
          return {
            status: 'error',
            details: { code: 'book_not_found' },
            message: `Книга с ID ${bookId} не найдена`,
          };
        }

        if (input.coverId !== undefined) {
          if (input.coverId !== null) {
            upload = await this.files.take(
              { ownerId: input.ownerId, fileId: input.coverId },
              manager,
            );
            if (!upload) {
              return {
                status: 'error',
                details: { code: 'cover_unavailable' },
                message: 'Обложка недоступна',
              };
            }
            newCover = await this.books.saveCover(upload);
          }
          previousCover = book.cover;
          book.cover = newCover;
        }

        if (input.title !== undefined) book.title = input.title;
        if (input.genre !== undefined) book.genre = input.genre;
        if (input.pageCount !== undefined) book.pageCount = input.pageCount;
        if (input.publishYear !== undefined)
          book.publishYear = input.publishYear;
        book.updatedAt = new Date(
          Math.max(Date.now(), book.updatedAt.getTime() + 1),
        );
        const saved = await this.books.save(book, input.authorIds, manager);
        return {
          status: 'success',
          details: saved,
          message: 'Книга обновлена',
        };
      });
    } catch (error: unknown) {
      // После отката нужны и временная загрузка, и прежняя обложка.
      upload = null;
      previousCover = null;
      if (newCover) {
        await this.books.removeCover(newCover).catch(() => undefined);
      }
      if (this.books.isMissingAuthorError(error)) {
        return {
          status: 'error',
          details: { code: 'authors_not_found' },
          message: 'Один или несколько авторов не найдены',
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
