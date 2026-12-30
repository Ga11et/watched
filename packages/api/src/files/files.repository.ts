import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  EntityManager,
  IsNull,
  LessThanOrEqual,
  Not,
  Repository,
} from 'typeorm';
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

  findAttached(
    id: string,
  ): Promise<Pick<MediaFile, 'path' | 'contentType'> | null> {
    return this.files.findOne({
      select: { contentType: true, path: true },
      where: { id, attachment: Not(IsNull()) },
    });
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

  async attach(
    id: string,
    attachment: string,
    manager: EntityManager,
  ): Promise<void> {
    await manager.update(MediaFile, { id }, { attachment });
  }

  async detach(attachment: string, manager: EntityManager): Promise<void> {
    // Файл сразу недоступен для повторной привязки. Удалим его с диска после коммита.
    await manager.update(
      MediaFile,
      { attachment },
      {
        attachment: null,
        expiresAt: new Date(0),
      },
    );
  }

  lockExpired(
    manager: EntityManager,
    id?: string,
  ): Promise<Pick<MediaFile, 'id' | 'path'>[]> {
    return manager.find(MediaFile, {
      select: { id: true, path: true },
      where: {
        ...(id !== undefined && { id }),
        attachment: IsNull(),
        expiresAt: LessThanOrEqual(new Date()),
      },
      lock: { mode: 'pessimistic_write', onLocked: 'skip_locked' },
    });
  }

  async remove(id: string, manager: EntityManager): Promise<void> {
    await manager.delete(MediaFile, id);
  }
}
