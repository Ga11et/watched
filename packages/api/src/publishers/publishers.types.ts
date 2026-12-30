import type { ActionResult } from '../common/action.types';
import type { PublisherDetailsDto } from './dto/response/publisher-details.dto';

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
