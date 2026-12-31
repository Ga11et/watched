import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { CurrentUserListBookDto } from '../../../books/dto/response/current-user-list-book.dto';
import { UserBookEntryDto } from './user-book-entry.dto';

@ApiSchema({ name: 'UserBook' })
export class CurrentUserBookDto extends UserBookEntryDto {
  @ApiProperty({ type: CurrentUserListBookDto })
  declare book: CurrentUserListBookDto;
}
