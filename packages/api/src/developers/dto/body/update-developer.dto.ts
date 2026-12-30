import { PartialType } from '@nestjs/swagger';
import { DeveloperFieldsDto } from './developer-fields.dto';

export class UpdateDeveloperDto extends PartialType(DeveloperFieldsDto, {
  skipNullProperties: false,
}) {}
