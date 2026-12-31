import { ApiSchema, PartialType } from '@nestjs/swagger';
import { DeveloperFieldsDto } from './developer-fields.dto';

@ApiSchema({ additionalProperties: false })
export class UpdateDeveloperDto extends PartialType(DeveloperFieldsDto, {
  skipNullProperties: false,
}) {}
