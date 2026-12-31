import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PublishersService } from '../publishers.service';
import type {
  DeletePublisherInput,
  DeletePublisherResult,
} from '../publishers.types';

@Injectable()
export class DeletePublisherAction {
  constructor(
    private readonly db: DataSource,
    private readonly publishers: PublishersService,
  ) {}

  async execute({
    publisherId,
  }: DeletePublisherInput): Promise<DeletePublisherResult> {
    let photoToRemove: string | null = null;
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

        await this.publishers.remove(publisher.id, manager);
        photoToRemove = publisher.photo;
        return { status: 'success', details: [], message: 'Издатель удалён' };
      });
    } catch {
      // При откате издатель сохраняет логотип.
      photoToRemove = null;
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось удалить издателя',
      };
    } finally {
      if (photoToRemove !== null) {
        await this.publishers
          .removeUnusedPhoto(photoToRemove)
          .catch(() => undefined);
      }
    }
  }
}
