import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FileAttachmentsService } from '../../files/file-attachments.service';
import type { UploadedFile } from '../../files/files.types';
import { BooksService } from '../books.service';
import type { CreateBookInput, CreateBookResult } from '../books.types';
import { Book } from '../entities/book.entity';

@Injectable()
export class CreateBookAction {
  constructor(
    private readonly db: DataSource,
    private readonly books: BooksService,
    private readonly files: FileAttachmentsService,
  ) {}

  async execute(input: CreateBookInput): Promise<CreateBookResult> {
    let upload: UploadedFile | null = null;
    let newCover: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        if (input.coverId != null) {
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
        const book = new Book();
        book.title = input.title;
        book.genre = input.genre ?? null;
        book.pageCount = input.pageCount ?? null;
        book.publishYear = input.publishYear ?? null;
        book.cover = newCover;
        const saved = await this.books.save(book, input.authorIds, manager);
        return { status: 'success', details: saved, message: 'Книга создана' };
      });
    } catch (error: unknown) {
      // После отката временная загрузка доступна для повторной попытки.
      upload = null;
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
        message: 'Не удалось создать книгу',
      };
    } finally {
      if (upload) {
        await this.files.removeFile(upload).catch(() => undefined);
      }
    }
  }
}
