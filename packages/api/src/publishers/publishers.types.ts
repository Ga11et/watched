import type { ActionResult } from '../common/action.types';
import type { PublisherDetailsDto } from './dto/response/publisher-details.dto';

export interface CreatePublisherInput {
  readonly ownerId: string;
  readonly fullName: string;
  readonly comment?: string | null;
  readonly photoId?: string | null;
}

export interface UpdatePublisherInput {
  readonly ownerId: string;
  readonly publisherId: string;
  readonly fullName?: string;
  readonly comment?: string | null;
  readonly photoId?: string | null;
}

export interface DeletePublisherInput {
  readonly publisherId: string;
}

export type CreatePublisherResult = Exclude<
  ActionResult<
    PublisherDetailsDto,
    { readonly code: 'photo_unavailable' | 'internal_error' }
  >,
  { status: 'skip' }
>;

export type UpdatePublisherResult = Exclude<
  ActionResult<
    PublisherDetailsDto,
    {
      readonly code:
        'publisher_not_found' | 'photo_unavailable' | 'internal_error';
    }
  >,
  { status: 'skip' }
>;

export type DeletePublisherResult = Exclude<
  ActionResult<
    readonly [],
    { readonly code: 'publisher_not_found' | 'internal_error' }
  >,
  { status: 'skip' }
>;

export interface PublisherForGame {
  readonly id: string;
  readonly fullName: string;
  readonly photo: string | null;
  readonly comment: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
