import type { ActionResult } from '../common/action.types';
import type { BookDto } from './dto/response/book.dto';

export type BookWriteConflict = 'authors_not_found' | 'book_in_use';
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
