import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FilesService } from '../../files/files.service';
import type { UploadedFile } from '../../files/files.types';
import { AuthorsService, PhotoUnavailableError } from '../authors.service';
import type { AuthorWriteResult } from '../authors.types';
import type { CreateAuthorDto } from '../dto/body/create-author.dto';
import type { AuthorDto } from '../dto/response/author.dto';
import { Author } from '../entities/author.entity';

@Injectable()
export class CreateAuthorAction {
  private readonly logger = new Logger(CreateAuthorAction.name);

  constructor(
    private readonly db: DataSource,
    private readonly authors: AuthorsService,
    private readonly files: FilesService,
  ) {}

  async execute(
    ownerId: string,
    dto: CreateAuthorDto,
  ): Promise<AuthorWriteResult> {
    let upload: UploadedFile | null = null;
    let newPhoto: string | null = null;
    let saved: AuthorDto;
    try {
      saved = await this.db.transaction(async (manager) => {
        const author = new Author();
        author.fullName = dto.fullName;
        author.comment = dto.comment ?? null;

        if (dto.photoId != null) {
          upload = await this.files.take(
            { ownerId, fileId: dto.photoId },
            manager,
          );
          if (!upload) throw new PhotoUnavailableError();
          newPhoto = await this.authors.savePhoto(upload);
        }
        author.photo = newPhoto;
        return this.authors.save(author, manager);
      });
    } catch (error: unknown) {
      if (newPhoto) {
        await this.authors
          .removePhoto(newPhoto)
          .catch((cleanupError: unknown) => this.logger.warn(cleanupError));
      }
      if (error instanceof PhotoUnavailableError) {
        return {
          status: 'error',
          details: { code: 'photo_unavailable' },
          message: error.message,
        };
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось создать автора',
      };
    }

    if (upload) {
      await this.files
        .removeFile(upload)
        .catch((error: unknown) => this.logger.warn(error));
    }
    return { status: 'success', details: saved, message: 'Автор создан' };
  }
}
