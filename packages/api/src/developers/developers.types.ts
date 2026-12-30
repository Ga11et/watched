import type { ActionResult } from '../common/action.types';
import type { DeveloperDetailsDto } from './dto/response/developer-details.dto';

export type CreateDeveloperResult = Exclude<
  ActionResult<
    DeveloperDetailsDto,
    { readonly code: 'photo_unavailable' | 'internal_error' }
  >,
  { status: 'skip' }
>;

export type UpdateDeveloperResult = Exclude<
  ActionResult<
    DeveloperDetailsDto,
    {
      readonly code:
        'developer_not_found' | 'photo_unavailable' | 'internal_error';
    }
  >,
  { status: 'skip' }
>;

export type DeleteDeveloperResult = Exclude<
  ActionResult<
    readonly [],
    { readonly code: 'developer_not_found' | 'internal_error' }
  >,
  { status: 'skip' }
>;
