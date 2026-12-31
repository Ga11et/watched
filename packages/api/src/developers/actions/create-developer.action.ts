import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FilesForDevelopersService } from '../../files/files-for-developers.service';
import type { UploadedFile } from '../../files/files.types';
import { DevelopersService } from '../developers.service';
import type { CreateDeveloperResult } from '../developers.types';
import type { CreateDeveloperDto } from '../dto/body/create-developer.dto';
import { Developer } from '../entities/developer.entity';

@Injectable()
export class CreateDeveloperAction {
  constructor(
    private readonly db: DataSource,
    private readonly developers: DevelopersService,
    private readonly files: FilesForDevelopersService,
  ) {}

  async execute(
    ownerId: string,
    dto: CreateDeveloperDto,
  ): Promise<CreateDeveloperResult> {
    let upload: UploadedFile | null = null;
    let newPhoto: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        const developer = new Developer();
        developer.fullName = dto.fullName;
        developer.comment = dto.comment ?? null;

        if (dto.photoId != null) {
          upload = await this.files.take(
            { ownerId, fileId: dto.photoId },
            manager,
          );
          if (!upload) {
            return {
              status: 'error',
              details: { code: 'photo_unavailable' },
              message: 'Логотип недоступен',
            };
          }
          newPhoto = await this.developers.savePhoto(upload);
        }
        developer.photo = newPhoto;
        const saved = await this.developers.save(developer, manager);
        return {
          status: 'success',
          details: saved,
          message: 'Разработчик создан',
        };
      });
    } catch {
      // После отката временная загрузка доступна для повторной попытки.
      upload = null;
      if (newPhoto) {
        await this.developers.removePhoto(newPhoto).catch(() => undefined);
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось создать разработчика',
      };
    } finally {
      if (upload) {
        await this.files.removeFile(upload).catch(() => undefined);
      }
    }
  }
}
