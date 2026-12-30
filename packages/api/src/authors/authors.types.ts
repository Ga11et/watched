import type { ActionResult } from '../common/action.types';
import type { AuthorDto } from './dto/response/author.dto';

export type CreateAuthorResult = Exclude<
  ActionResult<
    AuthorDto,
    { readonly code: 'photo_unavailable' | 'internal_error' }
  >,
  { status: 'skip' }
>;

export type UpdateAuthorResult = Exclude<
  ActionResult<
    AuthorDto,
    {
      readonly code:
        'author_not_found' | 'photo_unavailable' | 'internal_error';
    }
  >,
  { status: 'skip' }
>;

export type DeleteAuthorResult = Exclude<
  ActionResult<
    readonly [],
    { readonly code: 'author_not_found' | 'internal_error' }
  >,
  { status: 'skip' }
>;
