import {
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import { rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import { DataSource, type EntityManager } from 'typeorm';
import { isUuid } from '../common/utils/uuid.util';
import type { UploadedFileDto } from './dto/response/uploaded-file.dto';
import {
  PRIVATE_UPLOADS_DIRECTORY,
  UPLOAD_LIFETIME_MS,
} from './files.constants';
import { FilesRepository } from './files.repository';
import type { TakeUploadInput, UploadedFile } from './files.types';

@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);

  constructor(
    private readonly files: FilesRepository,
    private readonly db: DataSource,
  ) {}

  async upload(
    ownerId: string,
    file: Express.Multer.File | undefined,
  ): Promise<UploadedFileDto> {
    if (!file) {
      throw new UnprocessableEntityException({
        violations: { file: 'Файл обязателен' },
      });
    }
    const expiresAt = new Date(Date.now() + UPLOAD_LIFETIME_MS);
    try {
      const id = await this.files.upload({
        ownerId,
        path: file.path,
        contentType: file.mimetype,
        expiresAt,
      });
      return { id, expiresAt: expiresAt.toISOString() };
    } catch (error: unknown) {
      await rm(file.path, { force: true });
      throw error;
    }
  }

  async take(
    input: TakeUploadInput,
    manager: EntityManager,
  ): Promise<UploadedFile | null> {
    if (!isUuid(input.fileId)) return null;
    const file = await this.files.findById(input.fileId, manager);
    if (!file || file.ownerId !== input.ownerId) return null;

    // Оба запроса могут прочитать запись, но удалить её сможет только один.
    const removed = await this.files.remove(input, manager);
    // Пока DELETE ждал завершения другой транзакции, срок мог истечь.
    if (!removed || file.expiresAt.getTime() <= Date.now()) return null;
    return { path: file.path, contentType: file.contentType };
  }

  async removeFile({ path }: UploadedFile): Promise<void> {
    if (dirname(path) !== PRIVATE_UPLOADS_DIRECTORY) return;
    try {
      await rm(path, { force: true });
    } catch (error: unknown) {
      this.logger.warn(
        'Не удалось удалить временный файл после коммита',
        error,
      );
    }
  }

  deleteExpired(): Promise<number> {
    return this.db.transaction(async (manager) => {
      const expired = await this.files.lockExpired(manager);
      for (const file of expired) {
        await rm(file.path, { force: true });
        await this.files.removeExpired(file.id, manager);
      }
      return expired.length;
    });
  }
}
