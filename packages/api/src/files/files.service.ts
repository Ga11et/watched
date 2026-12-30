import {
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { DataSource, type EntityManager } from 'typeorm';
import { isUuid } from '../common/utils/uuid.util';
import type { UploadedFileDto } from './dto/response/uploaded-file.dto';
import { UPLOAD_LIFETIME_MS } from './files.constants';
import { FilesRepository } from './files.repository';
import type { UseUploadInput } from './files.types';

// В публичное имя попадают только расширения растровых изображений.
const extensions = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/gif', '.gif'],
  ['image/webp', '.webp'],
  ['image/avif', '.avif'],
]);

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

  // Оригинал нужен до подтверждения транзакции, чтобы при откате можно было повторить запрос.
  async withUpload<T>(
    { fileId, ownerId, directory }: UseUploadInput,
    save: (manager: EntityManager, path: string) => Promise<T>,
  ): Promise<T | null> {
    if (!isUuid(fileId)) return null;
    if (!/^[a-z0-9-]+$/.test(directory)) {
      throw new Error('Недопустимый каталог загрузки');
    }
    let copy: string | undefined;
    let result: { saved: T; original: string } | null;
    try {
      result = await this.db.transaction(async (manager) => {
        const file = await this.files.lockUpload(fileId, ownerId, manager);
        if (!file || file.expiresAt.getTime() <= Date.now()) return null;

        const name = await this.copyUpload(
          file.path,
          file.contentType,
          directory,
        );
        if (!name) return null;
        copy = join('uploads', directory, name);
        await this.files.remove(fileId, manager);
        const saved = await save(manager, `/uploads/${directory}/${name}`);
        return { saved, original: file.path };
      });
    } catch (error: unknown) {
      if (copy) await this.removeFile(copy);
      throw error;
    }
    if (!result) return null;
    await this.removeFile(result.original);
    return result.saved;
  }

  private async copyUpload(
    path: string,
    contentType: string,
    directory: string,
  ): Promise<string | null> {
    const name = randomUUID() + (extensions.get(contentType) ?? '.bin');
    const folder = join('uploads', directory);
    await mkdir(folder, { recursive: true });
    try {
      await copyFile(path, join(folder, name), constants.COPYFILE_EXCL);
      return name;
    } catch (error: unknown) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'ENOENT'
      )
        return null;
      throw error;
    }
  }

  private async removeFile(path: string): Promise<void> {
    try {
      await rm(path, { force: true });
    } catch (error: unknown) {
      this.logger.warn(
        'Не удалось удалить файл после завершения транзакции',
        error,
      );
    }
  }

  deleteExpired(): Promise<number> {
    return this.db.transaction(async (manager) => {
      const expired = await this.files.lockExpired(manager);
      for (const file of expired) {
        await rm(file.path, { force: true });
        await this.files.remove(file.id, manager);
      }
      return expired.length;
    });
  }
}
