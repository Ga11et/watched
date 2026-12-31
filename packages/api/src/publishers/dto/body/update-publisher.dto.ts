import { ApiSchema, PartialType } from '@nestjs/swagger';
import { PublisherFieldsDto } from './publisher-fields.dto';

@ApiSchema({ additionalProperties: false })
export class UpdatePublisherDto extends PartialType(PublisherFieldsDto, {
  skipNullProperties: false,
}) {}
