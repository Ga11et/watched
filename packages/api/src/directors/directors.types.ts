import type { ActionResult } from '../common/action.types';
import type { DirectorDto } from './dto/response/director.dto';

export interface CreateDirectorInput {
  readonly ownerId: string;
  readonly fullName: string;
  readonly comment?: string | null;
  readonly photoId?: string | null;
}

export interface UpdateDirectorInput {
  readonly ownerId: string;
  readonly directorId: string;
  readonly fullName?: string;
  readonly comment?: string | null;
  readonly photoId?: string | null;
}

export interface DeleteDirectorInput {
  readonly directorId: string;
}

export type CreateDirectorResult = Exclude<
  ActionResult<
    DirectorDto,
    { readonly code: 'photo_unavailable' | 'internal_error' }
  >,
  { status: 'skip' }
>;

export type UpdateDirectorResult = Exclude<
  ActionResult<
    DirectorDto,
    {
      readonly code:
        'director_not_found' | 'photo_unavailable' | 'internal_error';
    }
  >,
  { status: 'skip' }
>;

export type DeleteDirectorResult = Exclude<
  ActionResult<
    readonly [],
    { readonly code: 'director_not_found' | 'internal_error' }
  >,
  { status: 'skip' }
>;

export interface DirectorForMovie {
  readonly id: string;
  readonly fullName: string;
  readonly photo: string | null;
  readonly comment: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
