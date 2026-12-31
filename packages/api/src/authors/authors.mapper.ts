import type { AuthorForBook } from './authors.types';
import type { AuthorStatsDto } from './dto/response/author-stats.dto';
import type { AuthorDto } from './dto/response/author.dto';
import type { BookAuthorDto } from './dto/response/book-author.dto';
import type { Author } from './entities/author.entity';

export function toAuthorDto(author: Author): AuthorDto {
  return {
    id: author.id,
    fullName: author.fullName,
    photo: author.photo,
    comment: author.comment,
    createdAt: author.createdAt.toISOString(),
    updatedAt: author.updatedAt.toISOString(),
  };
}

export function toAuthorStatsDto(total: number): AuthorStatsDto {
  return { total };
}

export function toBookAuthorDto(author: AuthorForBook): BookAuthorDto {
  return {
    id: author.id,
    fullName: author.fullName,
    photo: author.photo,
    comment: author.comment,
    createdAt: author.createdAt.toISOString(),
    updatedAt: author.updatedAt.toISOString(),
  };
}
