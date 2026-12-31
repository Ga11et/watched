import { toBookAuthorDto } from '../authors/authors.mapper';
import type { BookForCurrentList, BookForList, BookStats } from './books.types';
import type { BookStatsDto } from './dto/response/book-stats.dto';
import type { BookDto } from './dto/response/book.dto';
import type { CurrentUserListBookDto } from './dto/response/current-user-list-book.dto';
import type { UserListBookDto } from './dto/response/user-list-book.dto';
import type { Book } from './entities/book.entity';

export function toBookDto(book: Book): BookDto {
  if (!book.authors) throw new Error('Не загружены авторы книги');
  return {
    id: book.id,
    title: book.title,
    genre: book.genre,
    pageCount: book.pageCount,
    publishYear: book.publishYear,
    cover: book.cover,
    authors: book.authors.map(toBookAuthorDto),
    createdAt: book.createdAt.toISOString(),
    updatedAt: book.updatedAt.toISOString(),
  };
}

export function toUserListBookDto(book: BookForList): UserListBookDto {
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

export function toCurrentUserListBookDto(
  book: BookForCurrentList,
): CurrentUserListBookDto {
  if (!book.authors) throw new Error('Не загружены авторы книги');
  return {
    ...toUserListBookDto(book),
    authors: book.authors.map(toBookAuthorDto),
  };
}

export function toBookStatsDto({ total, thisMonth }: BookStats): BookStatsDto {
  return { total, thisMonth };
}
