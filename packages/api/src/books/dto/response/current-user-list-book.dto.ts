import { ApiProperty } from '@nestjs/swagger';
import { BookAuthorDto } from '../../../authors/dto/response/book-author.dto';
import { UserListBookDto } from './user-list-book.dto';

export class CurrentUserListBookDto extends UserListBookDto {
  @ApiProperty({ type: [BookAuthorDto] })
  declare authors: BookAuthorDto[];
}
