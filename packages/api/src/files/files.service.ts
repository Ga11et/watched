import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { rm } from 'node:fs/promises';
import { DataSource } from 'typeorm';
import type { UploadedFileDto } from './dto/response/uploaded-file.dto';
import { UPLOAD_LIFETIME_MS } from './files.constants';
import { FilesRepository } from './files.repository';

@Injectable()
export class FilesService {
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
