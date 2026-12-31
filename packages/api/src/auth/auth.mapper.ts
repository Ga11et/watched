import { toAuthUserDto } from '../users/users.mapper';
import type { UserAccount } from '../users/users.types';
import type { AuthResponseDto } from './dto/response/auth-response.dto';

export function toAuthResponseDto(
  token: string,
  account: UserAccount,
): AuthResponseDto {
  return { token, user: toAuthUserDto(account) };
}
