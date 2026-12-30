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
import type { UploadRef, UploadedFile } from './files.types';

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
    ref: UploadRef,
    manager: EntityManager,
  ): Promise<UploadedFile | null> {
    if (!isUuid(ref.fileId)) return null;
    const file = await this.files.findByIdForUpdate(ref, manager);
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
    const failures = new Map<string, unknown>();
    let deleted = 0;
    while (true) {
      const found = await this.db.transaction(async (manager) => {
        const file = await this.files.findExpiredForUpdate(
          expiredBy,
          [...failures.keys()],
          manager,
        );
        if (!file) return false;

        try {
          await rm(file.path, { force: true });
        } catch (error: unknown) {
          // Запись остаётся для повтора при следующем запуске очистки.
          failures.set(file.id, error);
          return true;
        }
        await this.files.remove(file.id, manager);
        deleted++;
        return true;
      });
      if (!found) break;
    }
    if (failures.size) {
      throw new AggregateError(
        failures.values(),
        `Удалено просроченных загрузок — ${deleted}, ошибок — ${failures.size}`,
      );
    }
    return deleted;
  }
}
