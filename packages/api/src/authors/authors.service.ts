import { Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { PublicImageStore } from '../common/public-image.store';
import { isUuid } from '../common/utils/uuid.util';
import type { UploadedFile } from '../files/files.types';
import { toAuthorDto, toAuthorStatsDto } from './authors.mapper';
import { AuthorsRepository } from './authors.repository';
import type { ListAuthorsQueryDto } from './dto/query/list-authors-query.dto';
import type { AuthorDto } from './dto/response/author.dto';
import type { AuthorStatsDto } from './dto/response/author-stats.dto';
import type { Author } from './entities/author.entity';

@Injectable()
export class AuthorsService {
  private readonly images = new PublicImageStore('authors');

  constructor(private readonly authors: AuthorsRepository) {}

  async findAll(query: ListAuthorsQueryDto): Promise<AuthorDto[]> {
    const authors = await this.authors.findAll(query);
    return authors.map(toAuthorDto);
  }

  async getStats(): Promise<AuthorStatsDto> {
    return toAuthorStatsDto(await this.authors.count());
  }

  async findOne(id: string): Promise<AuthorDto> {
    const author = isUuid(id) ? await this.authors.findById(id) : null;
    if (!author) throw new NotFoundException(`Автор с ID ${id} не найден`);
    return toAuthorDto(author);
  }

  async findByIdForUpdate(
    id: string,
    manager: EntityManager,
  ): Promise<Author | null> {
    if (!isUuid(id)) return null;
    return this.authors.findByIdForUpdate(id, manager);
  }

  async save(author: Author, manager: EntityManager): Promise<AuthorDto> {
    return toAuthorDto(await this.authors.save(author, manager));
  }

  remove(id: string, manager: EntityManager): Promise<void> {
    return this.authors.remove(id, manager);
  }

  savePhoto(file: UploadedFile): Promise<string> {
    return this.images.save(file);
  }

  async removeUnusedPhoto(photo: string): Promise<void> {
    if (!(await this.authors.isPhotoInUse(photo))) {
      await this.removePhoto(photo);
    }
  }

  removePhoto(photo: string): Promise<void> {
    return this.images.remove(photo);
  }
}
