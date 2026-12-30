import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Any,
  type EntityManager,
  LessThanOrEqual,
  Not,
  Repository,
} from 'typeorm';
import { MediaFile } from './entities/media-file.entity';
import type { UploadRef } from './files.types';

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

  findByIdForUpdate(
    { fileId, ownerId }: UploadRef,
    manager: EntityManager,
  ): Promise<MediaFile | null> {
    return manager.findOne(MediaFile, {
      where: { id: fileId, ownerId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  findExpiredForUpdate(
    expiredBy: Date,
    excludedIds: readonly string[],
    manager: EntityManager,
  ): Promise<MediaFile | null> {
    return manager.findOne(MediaFile, {
      where: {
        expiresAt: LessThanOrEqual(expiredBy),
        id: Not(Any(excludedIds)),
      },
      order: { expiresAt: 'ASC' },
      lock: { mode: 'pessimistic_write', onLocked: 'skip_locked' },
    });
  }

  async remove(id: string, manager: EntityManager): Promise<void> {
    await manager.delete(MediaFile, id);
  }
}
