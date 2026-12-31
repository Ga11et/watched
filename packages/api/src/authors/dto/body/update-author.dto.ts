import { ApiSchema, PartialType } from '@nestjs/swagger';
import { AuthorFieldsDto } from './author-fields.dto';

@ApiSchema({ additionalProperties: false })
export class UpdateAuthorDto extends PartialType(AuthorFieldsDto, {
  skipNullProperties: false,
}) {}
