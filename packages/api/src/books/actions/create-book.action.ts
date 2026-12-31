import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FileAttachmentsService } from '../../files/file-attachments.service';
import type { UploadedFile } from '../../files/files.types';
import { BooksService } from '../books.service';
import type { CreateBookResult } from '../books.types';
import type { CreateBookDto } from '../dto/body/create-book.dto';
import { Book } from '../entities/book.entity';

@Injectable()
export class CreateBookAction {
  constructor(
    private readonly db: DataSource,
    private readonly books: BooksService,
    private readonly files: FileAttachmentsService,
  ) {}

  async execute(
    ownerId: string,
    dto: CreateBookDto,
  ): Promise<CreateBookResult> {
    let upload: UploadedFile | null = null;
    let newCover: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        if (dto.coverId != null) {
          upload = await this.files.take(
            { ownerId, fileId: dto.coverId },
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
        book.title = dto.title;
        book.genre = dto.genre ?? null;
        book.pageCount = dto.pageCount ?? null;
        book.publishYear = dto.publishYear ?? null;
        book.cover = newCover;
        const saved = await this.books.save(book, dto.authorIds, manager);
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
