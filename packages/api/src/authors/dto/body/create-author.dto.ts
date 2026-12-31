import { ApiSchema } from '@nestjs/swagger';
import { AuthorFieldsDto } from './author-fields.dto';

@ApiSchema({ additionalProperties: false })
export class CreateAuthorDto extends AuthorFieldsDto {}
