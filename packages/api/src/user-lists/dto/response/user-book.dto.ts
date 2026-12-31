import { ApiProperty } from '@nestjs/swagger';
import { UserListBookDto } from '../../../books/dto/response/user-list-book.dto';
import { UserBookEntryDto } from './user-book-entry.dto';

export class UserBookDto extends UserBookEntryDto {
  @ApiProperty({ type: UserListBookDto })
  declare book: UserListBookDto;
}
