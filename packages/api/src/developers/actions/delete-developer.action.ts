import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DevelopersService } from '../developers.service';
import type {
  DeleteDeveloperInput,
  DeleteDeveloperResult,
} from '../developers.types';

@Injectable()
export class DeleteDeveloperAction {
  constructor(
    private readonly db: DataSource,
    private readonly developers: DevelopersService,
  ) {}

  async execute({
    developerId,
  }: DeleteDeveloperInput): Promise<DeleteDeveloperResult> {
    let photoToRemove: string | null = null;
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

        await this.developers.remove(developer.id, manager);
        photoToRemove = developer.photo;
        return {
          status: 'success',
          details: [],
          message: 'Разработчик удалён',
        };
      });
    } catch {
      // При откате разработчик сохраняет логотип.
      photoToRemove = null;
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось удалить разработчика',
      };
    } finally {
      if (photoToRemove !== null) {
        await this.developers
          .removeUnusedPhoto(photoToRemove)
          .catch(() => undefined);
      }
    }
  }
}
