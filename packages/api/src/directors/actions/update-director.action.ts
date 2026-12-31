import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FileAttachmentsService } from '../../files/file-attachments.service';
import type { UploadedFile } from '../../files/files.types';
import { DirectorsService } from '../directors.service';
import type {
  UpdateDirectorInput,
  UpdateDirectorResult,
} from '../directors.types';

@Injectable()
export class UpdateDirectorAction {
  constructor(
    private readonly db: DataSource,
    private readonly directors: DirectorsService,
    private readonly files: FileAttachmentsService,
  ) {}

  async execute(input: UpdateDirectorInput): Promise<UpdateDirectorResult> {
    let upload: UploadedFile | null = null;
    let newPhoto: string | null = null;
    let previousPhoto: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        const { directorId } = input;
        const director = await this.directors.findByIdForUpdate(
          directorId,
          manager,
        );
        if (!director) {
          return {
            status: 'error',
            details: { code: 'director_not_found' },
            message: `Режиссёр с ID ${directorId} не найден`,
          };
        }

        if (input.fullName !== undefined) {
          director.fullName = input.fullName;
        }
        if (input.comment !== undefined) {
          director.comment = input.comment;
        }

        if (input.photoId !== undefined) {
          if (input.photoId !== null) {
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
          previousPhoto = director.photo;
          director.photo = newPhoto;
        }

        director.updatedAt = new Date(
          Math.max(Date.now(), director.updatedAt.getTime() + 1),
        );
        const saved = await this.directors.save(director, manager);
        return {
          status: 'success',
          details: saved,
          message: 'Режиссёр обновлён',
        };
      });
    } catch {
      // После отката нужны и временная загрузка, и прежняя фотография.
      upload = null;
      previousPhoto = null;
      if (newPhoto) {
        await this.directors.removePhoto(newPhoto).catch(() => undefined);
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось обновить режиссёра',
      };
    } finally {
      if (upload) {
        await this.files.removeFile(upload).catch(() => undefined);
      }
      if (previousPhoto !== null) {
        await this.directors
          .removeUnusedPhoto(previousPhoto)
          .catch(() => undefined);
      }
    }
  }
}
