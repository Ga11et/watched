import { ApiSchema, PartialType } from '@nestjs/swagger';
import { DirectorFieldsDto } from './director-fields.dto';

@ApiSchema({ additionalProperties: false })
export class UpdateDirectorDto extends PartialType(DirectorFieldsDto, {
  skipNullProperties: false,
}) {}
