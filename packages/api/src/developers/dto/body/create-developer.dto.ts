import { ApiSchema } from '@nestjs/swagger';
import { DeveloperFieldsDto } from './developer-fields.dto';

@ApiSchema({ additionalProperties: false })
export class CreateDeveloperDto extends DeveloperFieldsDto {}
