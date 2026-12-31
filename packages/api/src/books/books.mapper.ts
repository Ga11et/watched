import type { UserListBookDto } from './dto/response/user-list-book.dto';
import type { Book } from './entities/book.entity';

export function toUserListBookDto(book: Book): UserListBookDto {
  return {
    id: book.id,
    title: book.title,
    genre: book.genre,
    pageCount: book.pageCount,
    publishYear: book.publishYear,
    cover: book.cover,
    createdAt: book.createdAt.toISOString(),
    updatedAt: book.updatedAt.toISOString(),
  };
}
