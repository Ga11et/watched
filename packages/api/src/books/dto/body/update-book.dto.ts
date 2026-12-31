import { PartialType } from '@nestjs/swagger';
import { BookFieldsDto } from './book-fields.dto';

export class UpdateBookDto extends PartialType(BookFieldsDto, {
  skipNullProperties: false,
}) {}
