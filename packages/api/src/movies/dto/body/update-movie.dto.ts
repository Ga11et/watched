import { ApiSchema, PartialType } from '@nestjs/swagger';
import { MovieFieldsDto } from './movie-fields.dto';

@ApiSchema({ additionalProperties: false })
export class UpdateMovieDto extends PartialType(MovieFieldsDto, {
  skipNullProperties: false,
}) {}
