import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, LessThanOrEqual, MoreThan, Repository } from 'typeorm';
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

  findById(id: string, manager: EntityManager): Promise<MediaFile | null> {
    return manager.findOneBy(MediaFile, { id });
  }

  async remove(
    { fileId, ownerId }: TakeUploadInput,
    manager: EntityManager,
  ): Promise<boolean> {
    const result = await manager.delete(MediaFile, {
      id: fileId,
      ownerId,
      expiresAt: MoreThan(new Date()),
    });
    return result.affected === 1;
  }

  lockExpired(
    manager: EntityManager,
  ): Promise<Pick<MediaFile, 'id' | 'path'>[]> {
    return manager.find(MediaFile, {
      select: { id: true, path: true },
      where: {
        expiresAt: LessThanOrEqual(new Date()),
      },
      lock: { mode: 'pessimistic_write', onLocked: 'skip_locked' },
    });
  }

  async removeExpired(id: string, manager: EntityManager): Promise<void> {
    await manager.delete(MediaFile, id);
  }
}
