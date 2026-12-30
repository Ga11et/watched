import { PartialType } from '@nestjs/swagger';
import { DirectorFieldsDto } from './director-fields.dto';

export class UpdateDirectorDto extends PartialType(DirectorFieldsDto, {
  skipNullProperties: false,
}) {}
