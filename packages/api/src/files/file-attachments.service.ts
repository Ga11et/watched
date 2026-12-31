import { Injectable } from '@nestjs/common';
import { rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { EntityManager } from 'typeorm';
import { isUuid } from '../common/utils/uuid.util';
import { PRIVATE_UPLOADS_DIRECTORY } from './files.constants';
import { FilesRepository } from './files.repository';
import type { UploadRef, UploadedFile } from './files.types';

@Injectable()
export abstract class FileAttachmentsService {
  constructor(private readonly files: FilesRepository) {}

  async take(
    ref: UploadRef,
    manager: EntityManager,
  ): Promise<UploadedFile | null> {
    if (!isUuid(ref.fileId)) return null;
    try {
      const file = await this.files.findByIdForUpdate(ref, manager);
      if (!file || file.expiresAt.getTime() <= Date.now()) return null;

      await this.files.remove(file.id, manager);
      return { path: file.path, contentType: file.contentType };
    } catch {
      throw new Error('Не удалось получить временную загрузку');
    }
  }

  async removeFile({ path }: UploadedFile): Promise<void> {
    if (dirname(path) !== PRIVATE_UPLOADS_DIRECTORY) return;
    await rm(path, { force: true });
  }
}
