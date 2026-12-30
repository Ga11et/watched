import type { ActionResult } from '../common/action.types';
import type { BookDto } from './dto/response/book.dto';

export type BookRemoval =
  | { readonly kind: 'missing' }
  | { readonly kind: 'in_use' }
  | { readonly kind: 'deleted'; readonly cover: string | null };

export type BookReferenceErrorCode = 'authors_not_found' | 'cover_unavailable';
type SaveBookError = BookReferenceErrorCode | 'internal_error';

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
