import { PartialType } from '@nestjs/swagger';
import { PublisherFieldsDto } from './publisher-fields.dto';

export class UpdatePublisherDto extends PartialType(PublisherFieldsDto, {
  skipNullProperties: false,
}) {}
