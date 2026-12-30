import { PartialType } from '@nestjs/swagger';
import { AuthorFieldsDto } from './author-fields.dto';

export class UpdateAuthorDto extends PartialType(AuthorFieldsDto, {
  skipNullProperties: false,
}) {}
