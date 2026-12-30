import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FilesService } from '../../files/files.service';
import { AuthorsService } from '../authors.service';
import type { CreateAuthorDto } from '../dto/body/create-author.dto';
import type { UpdateAuthorDto } from '../dto/body/update-author.dto';
import type { AuthorDto } from '../dto/response/author.dto';

type SaveAuthorInput =
  | { readonly kind: 'create'; readonly dto: CreateAuthorDto }
  | {
      readonly kind: 'update';
      readonly id: string;
      readonly dto: UpdateAuthorDto;
    };

@Injectable()
export class SaveAuthorAction {
  constructor(
    private readonly db: DataSource,
    private readonly authors: AuthorsService,
    private readonly files: FilesService,
  ) {}

  async execute(ownerId: string, input: SaveAuthorInput): Promise<AuthorDto> {
    const { photoId } = input.dto;
    let newPhoto: string | null = null;
    const { saved, previousPhoto, upload } = await this.db
      .transaction(async (manager) => {
        const author =
          input.kind === 'create'
            ? this.authors.create(input.dto)
            : await this.authors.prepareUpdate(input.id, input.dto, manager);
        const previousPhoto = author.photo;
        const upload =
          photoId == null
            ? null
            : await this.files.take({ fileId: photoId, ownerId }, manager);

        if (upload) newPhoto = await this.authors.savePhoto(upload);
        if (photoId != null && !newPhoto) {
          throw new UnprocessableEntityException({
            violations: { photoId: 'Фотография недоступна' },
          });
        }

        if (photoId !== undefined) author.photo = newPhoto;
        const saved = await this.authors.save(author, manager);
        return { saved, previousPhoto, upload };
      })
      .catch(async (error: unknown) => {
        if (newPhoto) await this.authors.removeUnusedPhoto(newPhoto);
        throw error;
      });

    if (upload) await this.files.removeFile(upload);
    if (previousPhoto !== saved.photo) {
      await this.authors.removeUnusedPhoto(previousPhoto);
    }
    return saved;
  }
}
