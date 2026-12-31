import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FileAttachmentsService } from '../../files/file-attachments.service';
import type { UploadedFile } from '../../files/files.types';
import { PublishersService } from '../publishers.service';
import type {
  UpdatePublisherInput,
  UpdatePublisherResult,
} from '../publishers.types';

@Injectable()
export class UpdatePublisherAction {
  constructor(
    private readonly db: DataSource,
    private readonly publishers: PublishersService,
    private readonly files: FileAttachmentsService,
  ) {}

  async execute(input: UpdatePublisherInput): Promise<UpdatePublisherResult> {
    let upload: UploadedFile | null = null;
    let newPhoto: string | null = null;
    let previousPhoto: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        const { publisherId } = input;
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

        if (input.fullName !== undefined) {
          publisher.fullName = input.fullName;
        }
        if (input.comment !== undefined) {
          publisher.comment = input.comment;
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
