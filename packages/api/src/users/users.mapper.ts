import type { AuthUserDto } from './dto/response/auth-user.dto';
import type { UserForAuth } from './users.types';

export function toAuthUserDto(user: UserForAuth): AuthUserDto {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}
