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
    { fileId, ownerId }: TakeUploadInput,
    manager: EntityManager,
  ): Promise<UploadedFile | null> {
    if (!isUuid(fileId)) return null;
    const file = await this.files.findOneForUpdate(
      { fileId, ownerId },
      manager,
    );
    if (!file || file.expiresAt.getTime() <= Date.now()) return null;

    await this.files.remove(file.id, manager);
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

  async deleteExpired(): Promise<number> {
    const expiredBy = new Date();
    let deleted = 0;
    while (true) {
      const removed = await this.db.transaction(async (manager) => {
        const file = await this.files.findOneForUpdate({ expiredBy }, manager);
        if (!file) return false;
        await rm(file.path, { force: true });
        await this.files.remove(file.id, manager);
        return true;
      });
      if (!removed) return deleted;
      deleted++;
    }
  }
}
