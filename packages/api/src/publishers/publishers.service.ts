import { Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { PublicImageStore } from '../common/public-image.store';
import { isUuid } from '../common/utils/uuid.util';
import type { UploadedFile } from '../files/files.types';
import {
  toPublisherDto,
  toPublisherStatsDto,
  toPublisherDetailsDto,
} from './publishers.mapper';
import { PublishersRepository } from './publishers.repository';
import type { ListPublishersQueryDto } from './dto/query/list-publishers-query.dto';
import type { PublisherDetailsDto } from './dto/response/publisher-details.dto';
import type { PublisherDto } from './dto/response/publisher.dto';
import type { PublisherStatsDto } from './dto/response/publisher-stats.dto';
import type { Publisher } from './entities/publisher.entity';

@Injectable()
export class PublishersService {
  private readonly images = new PublicImageStore('publishers');

  constructor(private readonly publishers: PublishersRepository) {}

  async findAll(query: ListPublishersQueryDto): Promise<PublisherDto[]> {
    const publishers = await this.publishers.findAll(query);
    return publishers.map(toPublisherDto);
  }

  async getStats(): Promise<PublisherStatsDto> {
    return toPublisherStatsDto(await this.publishers.count());
  }

  async findOne(
    id: string,
    manager?: EntityManager,
  ): Promise<PublisherDetailsDto> {
    const publisher = isUuid(id)
      ? await this.publishers.findById(id, manager)
      : null;
    if (!publisher) {
      throw new NotFoundException(`Издатель с ID ${id} не найден`);
    }
    return toPublisherDetailsDto(publisher);
  }

  async findByIdForUpdate(
    id: string,
    manager: EntityManager,
  ): Promise<Publisher | null> {
    if (!isUuid(id)) return null;
    return this.publishers.findByIdForUpdate(id, manager);
  }

  async save(
    publisher: Publisher,
    manager: EntityManager,
  ): Promise<PublisherDetailsDto> {
    // Игры загружаем только для ответа, чтобы save не менял связи.
    const saved = await this.publishers.save(publisher, manager);
    return this.findOne(saved.id, manager);
  }

  remove(id: string, manager: EntityManager): Promise<void> {
    return this.publishers.remove(id, manager);
  }

  savePhoto(file: UploadedFile): Promise<string> {
    return this.images.save(file);
  }

  async removeUnusedPhoto(photo: string): Promise<void> {
    if (!(await this.publishers.isPhotoInUse(photo))) {
      await this.removePhoto(photo);
    }
  }

  removePhoto(photo: string): Promise<void> {
    return this.images.remove(photo);
  }
}
