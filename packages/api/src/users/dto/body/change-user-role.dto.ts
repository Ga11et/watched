import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { UserRole } from '../../users.constants';

@ApiSchema({ additionalProperties: false })
export class ChangeUserRoleDto {
  @ApiProperty({
    description: 'Роль пользователя',
    enum: UserRole,
    example: UserRole.USER,
  })
  @IsEnum(UserRole)
  declare readonly role: UserRole;
}
