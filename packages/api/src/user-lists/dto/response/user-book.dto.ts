import { ApiProperty } from '@nestjs/swagger';
import { UserEntryDto } from './user-entry.dto';
import { UserListBookDto } from '../../../books/dto/response/user-list-book.dto';

export class UserBookDto extends UserEntryDto {
  @ApiProperty({ format: 'uuid' })
  bookId: string;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  readAt: string | null;

  @ApiProperty({ type: UserListBookDto })
  book: UserListBookDto;
}
