import { ApiSchema } from '@nestjs/swagger';
import { PublisherFieldsDto } from './publisher-fields.dto';

@ApiSchema({ additionalProperties: false })
export class CreatePublisherDto extends PublisherFieldsDto {}
