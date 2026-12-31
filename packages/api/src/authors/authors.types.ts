import type { ActionResult } from '../common/action.types';
import type { AuthorDto } from './dto/response/author.dto';

export interface CreateAuthorInput {
  readonly ownerId: string;
  readonly fullName: string;
  readonly comment?: string | null;
  readonly photoId?: string | null;
}

export interface UpdateAuthorInput {
  readonly ownerId: string;
  readonly authorId: string;
  readonly fullName?: string;
  readonly comment?: string | null;
  readonly photoId?: string | null;
}

export interface DeleteAuthorInput {
  readonly authorId: string;
}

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

export interface AuthorForBook {
  readonly id: string;
  readonly fullName: string;
  readonly photo: string | null;
  readonly comment: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
