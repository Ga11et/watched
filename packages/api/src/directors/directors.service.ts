import { Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { PublicImageStore } from '../common/public-image.store';
import { isUuid } from '../common/utils/uuid.util';
import type { UploadedFile } from '../files/files.types';
import { toDirectorDto, toDirectorStatsDto } from './directors.mapper';
import { DirectorsRepository } from './directors.repository';
import type { ListDirectorsQueryDto } from './dto/query/list-directors-query.dto';
import type { DirectorDto } from './dto/response/director.dto';
import type { DirectorStatsDto } from './dto/response/director-stats.dto';
import type { Director } from './entities/director.entity';

@Injectable()
export class DirectorsService {
  private readonly images = new PublicImageStore('directors');

  constructor(private readonly directors: DirectorsRepository) {}

  async findAll(query: ListDirectorsQueryDto): Promise<DirectorDto[]> {
    const directors = await this.directors.findAll(query);
    return directors.map(toDirectorDto);
  }

  async getStats(): Promise<DirectorStatsDto> {
    return toDirectorStatsDto(await this.directors.count());
  }

  async findOne(id: string): Promise<DirectorDto> {
    const director = isUuid(id) ? await this.directors.findById(id) : null;
    if (!director) throw new NotFoundException(`Режиссёр с ID ${id} не найден`);
    return toDirectorDto(director);
  }

  async findByIdForUpdate(
    id: string,
    manager: EntityManager,
  ): Promise<Director | null> {
    if (!isUuid(id)) return null;
    return this.directors.findByIdForUpdate(id, manager);
  }

  async save(director: Director, manager: EntityManager): Promise<DirectorDto> {
    return toDirectorDto(await this.directors.save(director, manager));
  }

  remove(id: string, manager: EntityManager): Promise<void> {
    return this.directors.remove(id, manager);
  }

  savePhoto(file: UploadedFile): Promise<string> {
    return this.images.save(file);
  }

  async removeUnusedPhoto(photo: string): Promise<void> {
    if (!(await this.directors.isPhotoInUse(photo))) {
      await this.removePhoto(photo);
    }
  }

  removePhoto(photo: string): Promise<void> {
    return this.images.remove(photo);
  }
}
