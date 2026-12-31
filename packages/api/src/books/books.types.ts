import type { AuthorForBook } from '../authors/authors.types';
import type { ActionResult } from '../common/action.types';
import type { BookDto } from './dto/response/book.dto';

export interface BookStats {
  readonly total: number;
  readonly thisMonth: number;
}

export interface UpdateBookIds {
  readonly ownerId: string;
  readonly bookId: string;
}

export interface RemovedBook {
  readonly cover: string | null;
}

export interface BookForList {
  readonly id: string;
  readonly title: string;
  readonly genre: string | null;
  readonly pageCount: number | null;
  readonly publishYear: number | null;
  readonly cover: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface BookForCurrentList extends BookForList {
  readonly authors?: readonly AuthorForBook[];
}

type SaveBookError =
  'authors_not_found' | 'cover_unavailable' | 'internal_error';

export type CreateBookResult = Exclude<
  ActionResult<BookDto, { readonly code: SaveBookError }>,
  { status: 'skip' }
>;

export type UpdateBookResult = Exclude<
  ActionResult<BookDto, { readonly code: SaveBookError | 'book_not_found' }>,
  { status: 'skip' }
>;

export type DeleteBookResult = Exclude<
  ActionResult<
    readonly [],
    { readonly code: 'book_not_found' | 'book_in_use' | 'internal_error' }
  >,
  { status: 'skip' }
>;
