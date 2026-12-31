import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DirectorsService } from '../directors.service';
import type {
  DeleteDirectorInput,
  DeleteDirectorResult,
} from '../directors.types';

@Injectable()
export class DeleteDirectorAction {
  constructor(
    private readonly db: DataSource,
    private readonly directors: DirectorsService,
  ) {}

  async execute({
    directorId,
  }: DeleteDirectorInput): Promise<DeleteDirectorResult> {
    let photoToRemove: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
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

        await this.directors.remove(director.id, manager);
        photoToRemove = director.photo;
        return { status: 'success', details: [], message: 'Режиссёр удалён' };
      });
    } catch {
      // При откате режиссёр сохраняет фотографию.
      photoToRemove = null;
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось удалить режиссёра',
      };
    } finally {
      if (photoToRemove !== null) {
        await this.directors
          .removeUnusedPhoto(photoToRemove)
          .catch(() => undefined);
      }
    }
  }
}
