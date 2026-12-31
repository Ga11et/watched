import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FilesForDirectorsService } from '../../files/files-for-directors.service';
import type { UploadedFile } from '../../files/files.types';
import { DirectorsService } from '../directors.service';
import type { CreateDirectorResult } from '../directors.types';
import type { CreateDirectorDto } from '../dto/body/create-director.dto';
import { Director } from '../entities/director.entity';

@Injectable()
export class CreateDirectorAction {
  constructor(
    private readonly db: DataSource,
    private readonly directors: DirectorsService,
    private readonly files: FilesForDirectorsService,
  ) {}

  async execute(
    ownerId: string,
    dto: CreateDirectorDto,
  ): Promise<CreateDirectorResult> {
    let upload: UploadedFile | null = null;
    let newPhoto: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        const director = new Director();
        director.fullName = dto.fullName;
        director.comment = dto.comment ?? null;

        if (dto.photoId != null) {
          upload = await this.files.take(
            { ownerId, fileId: dto.photoId },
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
