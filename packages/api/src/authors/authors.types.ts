import type { ActionResult } from '../common/action.types';
import type { AuthorDto } from './dto/response/author.dto';

export type AuthorWriteResult = ActionResult<
  AuthorDto,
  {
    readonly code: 'author_not_found' | 'photo_unavailable' | 'internal_error';
  },
  AuthorDto
>;
