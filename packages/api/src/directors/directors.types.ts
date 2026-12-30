import type { ActionResult } from '../common/action.types';
import type { DirectorDto } from './dto/response/director.dto';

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
