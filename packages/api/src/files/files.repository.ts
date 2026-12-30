import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, LessThanOrEqual, Repository } from 'typeorm';
import { MediaFile } from './entities/media-file.entity';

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

  lockUpload(
    id: string,
    ownerId: string,
    manager: EntityManager,
  ): Promise<MediaFile | null> {
    return manager.findOne(MediaFile, {
      where: { id, ownerId },
      lock: { mode: 'pessimistic_write' },
    });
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

  async remove(id: string, manager: EntityManager): Promise<void> {
    await manager.delete(MediaFile, id);
  }
}
