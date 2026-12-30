import { ApiSchema } from '@nestjs/swagger';
import { MovieFieldsDto } from './movie-fields.dto';

@ApiSchema({ additionalProperties: false })
export class CreateMovieDto extends MovieFieldsDto {}
