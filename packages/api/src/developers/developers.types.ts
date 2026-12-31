import type { ActionResult } from '../common/action.types';
import type { DeveloperDetailsDto } from './dto/response/developer-details.dto';

export interface UpdateDeveloperIds {
  readonly ownerId: string;
  readonly developerId: string;
}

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

export interface DeveloperForGame {
  readonly id: string;
  readonly fullName: string;
  readonly photo: string | null;
  readonly comment: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
