import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FilesForPublishersService } from '../../files/files-for-publishers.service';
import type { UploadedFile } from '../../files/files.types';
import { PublishersService } from '../publishers.service';
import type { CreatePublisherResult } from '../publishers.types';
import type { CreatePublisherDto } from '../dto/body/create-publisher.dto';
import { Publisher } from '../entities/publisher.entity';

@Injectable()
export class CreatePublisherAction {
  constructor(
    private readonly db: DataSource,
    private readonly publishers: PublishersService,
    private readonly files: FilesForPublishersService,
  ) {}

  async execute(
    ownerId: string,
    dto: CreatePublisherDto,
  ): Promise<CreatePublisherResult> {
    let upload: UploadedFile | null = null;
    let newPhoto: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        const publisher = new Publisher();
        publisher.fullName = dto.fullName;
        publisher.comment = dto.comment ?? null;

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
          newPhoto = await this.publishers.savePhoto(upload);
        }
        publisher.photo = newPhoto;
        const saved = await this.publishers.save(publisher, manager);
        return {
          status: 'success',
          details: saved,
          message: 'Издатель создан',
        };
      });
    } catch {
      // После отката временная загрузка доступна для повторной попытки.
      upload = null;
      if (newPhoto) {
        await this.publishers.removePhoto(newPhoto).catch(() => undefined);
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось создать издателя',
      };
    } finally {
      if (upload) {
        await this.files.removeFile(upload).catch(() => undefined);
      }
    }
  }
}
