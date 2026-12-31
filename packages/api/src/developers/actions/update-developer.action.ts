import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FilesForDevelopersService } from '../../files/files-for-developers.service';
import type { UploadedFile } from '../../files/files.types';
import { DevelopersService } from '../developers.service';
import type {
  UpdateDeveloperIds,
  UpdateDeveloperResult,
} from '../developers.types';
import type { UpdateDeveloperDto } from '../dto/body/update-developer.dto';

@Injectable()
export class UpdateDeveloperAction {
  constructor(
    private readonly db: DataSource,
    private readonly developers: DevelopersService,
    private readonly files: FilesForDevelopersService,
  ) {}

  async execute(
    { developerId, ownerId }: UpdateDeveloperIds,
    dto: UpdateDeveloperDto,
  ): Promise<UpdateDeveloperResult> {
    let upload: UploadedFile | null = null;
    let newPhoto: string | null = null;
    let previousPhoto: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        const developer = await this.developers.findByIdForUpdate(
          developerId,
          manager,
        );
        if (!developer) {
          return {
            status: 'error',
            details: { code: 'developer_not_found' },
            message: `Разработчик с ID ${developerId} не найден`,
          };
        }

        if (dto.fullName !== undefined) {
          developer.fullName = dto.fullName;
        }
        if (dto.comment !== undefined) {
          developer.comment = dto.comment;
        }

        if (dto.photoId !== undefined) {
          if (dto.photoId !== null) {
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
          previousPhoto = developer.photo;
          developer.photo = newPhoto;
        }

        developer.updatedAt = new Date(
          Math.max(Date.now(), developer.updatedAt.getTime() + 1),
        );
        const saved = await this.developers.save(developer, manager);
        return {
          status: 'success',
          details: saved,
          message: 'Разработчик обновлён',
        };
      });
    } catch {
      // После отката нужны и временная загрузка, и прежний логотип.
      upload = null;
      previousPhoto = null;
      if (newPhoto) {
        await this.developers.removePhoto(newPhoto).catch(() => undefined);
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось обновить разработчика',
      };
    } finally {
      if (upload) {
        await this.files.removeFile(upload).catch(() => undefined);
      }
      if (previousPhoto !== null) {
        await this.developers
          .removeUnusedPhoto(previousPhoto)
          .catch(() => undefined);
      }
    }
  }
}
