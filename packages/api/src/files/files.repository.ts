import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, LessThanOrEqual, Repository } from 'typeorm';
import { MediaFile } from './entities/media-file.entity';
import type { TakeUploadInput } from './files.types';

@Injectable()
export class FilesRepository {
  constructor(
    @InjectRepository(MediaFile)
    private readonly files: Repository<MediaFile>,
  ) {}

  async upload(
    input: Pick<MediaFile, 'ownerId' | 'path' | 'contentType' | 'expiresAt'>,
  ): Promise<string> {
    const file = await this.files.save(this.files.create(input));
    return file.id;
  }

  findOneForUpdate(
    filter: TakeUploadInput | { readonly expiredBy: Date },
    manager: EntityManager,
  ): Promise<MediaFile | null> {
    const cleanup = 'expiredBy' in filter;
    return manager.findOne(MediaFile, {
      where: cleanup
        ? { expiresAt: LessThanOrEqual(filter.expiredBy) }
        : { id: filter.fileId, ownerId: filter.ownerId },
      ...(cleanup && { order: { expiresAt: 'ASC' } }),
      lock: {
        mode: 'pessimistic_write',
        ...(cleanup && { onLocked: 'skip_locked' }),
      },
    });
  }

  async remove(id: string, manager: EntityManager): Promise<void> {
    await manager.delete(MediaFile, id);
  }
}
