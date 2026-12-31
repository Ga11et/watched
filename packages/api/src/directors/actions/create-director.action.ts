import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FileAttachmentsService } from '../../files/file-attachments.service';
import type { UploadedFile } from '../../files/files.types';
import { DirectorsService } from '../directors.service';
import type {
  CreateDirectorInput,
  CreateDirectorResult,
} from '../directors.types';
import { Director } from '../entities/director.entity';

@Injectable()
export class CreateDirectorAction {
  constructor(
    private readonly db: DataSource,
    private readonly directors: DirectorsService,
    private readonly files: FileAttachmentsService,
  ) {}

  async execute(input: CreateDirectorInput): Promise<CreateDirectorResult> {
    let upload: UploadedFile | null = null;
    let newPhoto: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        const director = new Director();
        director.fullName = input.fullName;
        director.comment = input.comment ?? null;

        if (input.photoId != null) {
          upload = await this.files.take(
            { ownerId: input.ownerId, fileId: input.photoId },
            manager,
          );
          if (!upload) {
            return {
              status: 'error',
              details: { code: 'photo_unavailable' },
              message: 'Фотография недоступна',
            };
          }
          newPhoto = await this.directors.savePhoto(upload);
        }
        director.photo = newPhoto;
        const saved = await this.directors.save(director, manager);
        return {
          status: 'success',
          details: saved,
          message: 'Режиссёр создан',
        };
      });
    } catch {
      // После отката временная загрузка доступна для повторной попытки.
      upload = null;
      if (newPhoto) {
        await this.directors.removePhoto(newPhoto).catch(() => undefined);
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось создать режиссёра',
      };
    } finally {
      if (upload) {
        await this.files.removeFile(upload).catch(() => undefined);
      }
    }
  }
}
