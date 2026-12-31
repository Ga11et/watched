import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FilesForPublishersService } from '../../files/files-for-publishers.service';
import type { UploadedFile } from '../../files/files.types';
import { PublishersService } from '../publishers.service';
import type {
  UpdatePublisherIds,
  UpdatePublisherResult,
} from '../publishers.types';
import type { UpdatePublisherDto } from '../dto/body/update-publisher.dto';

@Injectable()
export class UpdatePublisherAction {
  constructor(
    private readonly db: DataSource,
    private readonly publishers: PublishersService,
    private readonly files: FilesForPublishersService,
  ) {}

  async execute(
    { publisherId, ownerId }: UpdatePublisherIds,
    dto: UpdatePublisherDto,
  ): Promise<UpdatePublisherResult> {
    let upload: UploadedFile | null = null;
    let newPhoto: string | null = null;
    let previousPhoto: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        const publisher = await this.publishers.findByIdForUpdate(
          publisherId,
          manager,
        );
        if (!publisher) {
          return {
            status: 'error',
            details: { code: 'publisher_not_found' },
            message: `Издатель с ID ${publisherId} не найден`,
          };
        }

        if (dto.fullName !== undefined) {
          publisher.fullName = dto.fullName;
        }
        if (dto.comment !== undefined) {
          publisher.comment = dto.comment;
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
            newPhoto = await this.publishers.savePhoto(upload);
          }
          previousPhoto = publisher.photo;
          publisher.photo = newPhoto;
        }

        publisher.updatedAt = new Date(
          Math.max(Date.now(), publisher.updatedAt.getTime() + 1),
        );
        const saved = await this.publishers.save(publisher, manager);
        return {
          status: 'success',
          details: saved,
          message: 'Издатель обновлён',
        };
      });
    } catch {
      // После отката нужны и временная загрузка, и прежний логотип.
      upload = null;
      previousPhoto = null;
      if (newPhoto) {
        await this.publishers.removePhoto(newPhoto).catch(() => undefined);
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось обновить издателя',
      };
    } finally {
      if (upload) {
        await this.files.removeFile(upload).catch(() => undefined);
      }
      if (previousPhoto !== null) {
        await this.publishers
          .removeUnusedPhoto(previousPhoto)
          .catch(() => undefined);
      }
    }
  }
}
