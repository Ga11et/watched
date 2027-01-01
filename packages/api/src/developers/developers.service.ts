import { Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { PublicImageStore } from '../common/public-image.store';
import { isUuid } from '../common/utils/uuid.util';
import type { UploadedFile } from '../files/files.types';
import {
  toDeveloperDto,
  toDeveloperListItemDto,
  toDeveloperStatsDto,
} from './developers.mapper';
import { DevelopersRepository } from './developers.repository';
import type { ListDevelopersQueryDto } from './dto/query/list-developers-query.dto';
import type { DeveloperDto } from './dto/response/developer.dto';
import type { DeveloperListItemDto } from './dto/response/developer-list-item.dto';
import type { DeveloperStatsDto } from './dto/response/developer-stats.dto';
import type { Developer } from './entities/developer.entity';

@Injectable()
export class DevelopersService {
  private readonly images = new PublicImageStore('developers');

  constructor(private readonly developers: DevelopersRepository) {}

  async findAll(
    query: ListDevelopersQueryDto,
  ): Promise<DeveloperListItemDto[]> {
    const developers = await this.developers.findAll(query);
    return developers.map(toDeveloperListItemDto);
  }

  async getStats(): Promise<DeveloperStatsDto> {
    return toDeveloperStatsDto(await this.developers.count());
  }

  async findOne(id: string, manager?: EntityManager): Promise<DeveloperDto> {
    const developer = isUuid(id)
      ? await this.developers.findById(id, manager)
      : null;
    if (!developer) {
      throw new NotFoundException(`Разработчик с ID ${id} не найден`);
    }
    return toDeveloperDto(developer);
  }

  async findByIdForUpdate(
    id: string,
    manager: EntityManager,
  ): Promise<Developer | null> {
    if (!isUuid(id)) return null;
    return this.developers.findByIdForUpdate(id, manager);
  }

  async save(
    developer: Developer,
    manager: EntityManager,
  ): Promise<DeveloperDto> {
    const saved = await this.developers.save(developer, manager);
    return this.findOne(saved.id, manager);
  }

  remove(id: string, manager: EntityManager): Promise<void> {
    return this.developers.remove(id, manager);
  }

  savePhoto(file: UploadedFile): Promise<string> {
    return this.images.save(file);
  }

  async removeUnusedPhoto(photo: string): Promise<void> {
    if (!(await this.developers.isPhotoInUse(photo))) {
      await this.removePhoto(photo);
    }
  }

  removePhoto(photo: string): Promise<void> {
    return this.images.remove(photo);
  }
}
