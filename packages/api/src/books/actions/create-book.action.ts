import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuthorsService } from '../../authors/authors.service';
import { FilesService } from '../../files/files.service';
import type { UploadedFile } from '../../files/files.types';
import { BookReferenceError } from '../books.errors';
import { BooksService } from '../books.service';
import type { CreateBookResult } from '../books.types';
import type { CreateBookDto } from '../dto/body/create-book.dto';
import { Book } from '../entities/book.entity';

@Injectable()
export class CreateBookAction {
  constructor(
    private readonly db: DataSource,
    private readonly books: BooksService,
    private readonly authors: AuthorsService,
    private readonly files: FilesService,
  ) {}

  async execute(
    ownerId: string,
    dto: CreateBookDto,
  ): Promise<CreateBookResult> {
    let upload: UploadedFile | null = null;
    let newCover: string | null = null;
    try {
      const saved = await this.db.transaction(async (manager) => {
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

        if (dto.coverId != null) {
          upload = await this.files.take(
            { ownerId, fileId: dto.coverId },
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
        const book = new Book();
        book.title = dto.title;
        book.genre = dto.genre ?? null;
        book.pageCount = dto.pageCount ?? null;
        book.publishYear = dto.publishYear ?? null;
        book.cover = newCover;
        return this.books.save(book, dto.authorIds, manager);
      });
      return { status: 'success', details: saved, message: 'Книга создана' };
    } catch (error: unknown) {
      // После отката временная загрузка доступна для повторной попытки.
      upload = null;
      if (newCover) {
        await this.books.removeCover(newCover).catch(() => undefined);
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
        message: 'Не удалось создать книгу',
      };
    } finally {
      if (upload) {
        await this.files.removeFile(upload).catch(() => undefined);
      }
    }
  }
}
