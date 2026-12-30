import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, LessThanOrEqual, Repository } from 'typeorm';
import { TemporaryFile } from './entities/temporary-file.entity';

@Injectable()
export class FilesRepository {
  constructor(
    @InjectRepository(TemporaryFile)
    private readonly files: Repository<TemporaryFile>,
  ) {}

  async upload(
    input: Pick<TemporaryFile, 'ownerId' | 'path' | 'expiresAt'>,
  ): Promise<string> {
    const file = await this.files.save(this.files.create(input));
    return file.id;
  }

  lockUpload(
    id: string,
    ownerId: string,
    manager: EntityManager,
  ): Promise<TemporaryFile | null> {
    return manager.findOne(TemporaryFile, {
      where: { id, ownerId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  lockExpired(
    manager: EntityManager,
  ): Promise<Pick<TemporaryFile, 'id' | 'path'>[]> {
    return manager.find(TemporaryFile, {
      select: { id: true, path: true },
      where: {
        expiresAt: LessThanOrEqual(new Date()),
      },
      lock: { mode: 'pessimistic_write', onLocked: 'skip_locked' },
    });
  }

  async remove(id: string, manager: EntityManager): Promise<void> {
    await manager.delete(TemporaryFile, id);
  }
}
