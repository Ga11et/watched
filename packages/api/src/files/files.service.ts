import {
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { open, rm, type FileHandle } from 'node:fs/promises';
import { DataSource, type EntityManager } from 'typeorm';
import { isUuid } from '../common/utils/uuid.util';
import type { UploadedFileDto } from './dto/response/uploaded-file.dto';
import { UPLOAD_LIFETIME_MS } from './files.constants';
import { FilesRepository } from './files.repository';
import type { FileAttachment, FileContent } from './files.types';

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

  private async openFile(path: string): Promise<FileHandle | null> {
    try {
      return await open(path, 'r');
    } catch (error: unknown) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        return null;
      }
      throw error;
    }
  }

  async read(id: string): Promise<FileContent> {
    const file = isUuid(id) ? await this.files.findAttached(id) : null;
    if (!file) throw new NotFoundException('Файл не найден');
    const handle = await this.openFile(file.path);
    if (!handle) throw new NotFoundException('Файл не найден');
    try {
      const { size } = await handle.stat();
      return {
        contentType: file.contentType,
        size,
        stream: handle.createReadStream(),
      };
    } catch (error: unknown) {
      await handle.close();
      throw error;
    }
  }

  async attach(
    input: { fileId: string; ownerId: string; attachment: string },
    manager: EntityManager,
  ): Promise<FileAttachment> {
    const { fileId, ownerId, attachment } = input;
    const file = await this.files.lockUpload(fileId, ownerId, manager);
    if (!file) return { kind: 'unavailable' };
    if (file.attachment !== null && file.attachment !== attachment) {
      return { kind: 'conflict' };
    }
    if (file.attachment === null) {
      if (file.expiresAt.getTime() <= Date.now())
        return { kind: 'unavailable' };
      const handle = await this.openFile(file.path);
      if (!handle) return { kind: 'unavailable' };
      await handle.close();
      await this.files.detach(attachment, manager);
      await this.files.attach(fileId, attachment, manager);
    }
    return { kind: 'attached', path: `/files/${file.id}` };
  }

  detach(attachment: string, manager: EntityManager): Promise<void> {
    return this.files.detach(attachment, manager);
  }

  async removeDetached(url: string | null): Promise<void> {
    if (!url?.startsWith('/files/')) return;
    const id = url.slice('/files/'.length);
    if (!isUuid(id)) return;
    try {
      await this.deleteExpired(id);
    } catch (error: unknown) {
      // Привязка уже снята. Команда files:cleanup повторит удаление.
      this.logger.warn('Не удалось удалить прежний файл', error);
    }
  }

  deleteExpired(id?: string): Promise<number> {
    return this.db.transaction(async (manager) => {
      const expired = await this.files.lockExpired(manager, id);
      for (const file of expired) {
        await rm(file.path, { force: true });
        await this.files.remove(file.id, manager);
      }
      return expired.length;
    });
  }
}
