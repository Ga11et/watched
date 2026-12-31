import { ApiSchema } from '@nestjs/swagger';
import { DirectorFieldsDto } from './director-fields.dto';

@ApiSchema({ additionalProperties: false })
export class CreateDirectorDto extends DirectorFieldsDto {}
