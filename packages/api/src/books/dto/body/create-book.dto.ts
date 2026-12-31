import { ApiSchema } from '@nestjs/swagger';
import { BookFieldsDto } from './book-fields.dto';

@ApiSchema({ additionalProperties: false })
export class CreateBookDto extends BookFieldsDto {}
