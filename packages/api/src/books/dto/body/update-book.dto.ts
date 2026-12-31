import { ApiSchema, PartialType } from '@nestjs/swagger';
import { BookFieldsDto } from './book-fields.dto';

@ApiSchema({ additionalProperties: false })
export class UpdateBookDto extends PartialType(BookFieldsDto, {
  skipNullProperties: false,
}) {}
