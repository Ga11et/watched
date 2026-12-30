import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole } from '../../users.constants';

export class UserDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Иван Иванов' })
  name!: string;

  @ApiProperty({ type: String, nullable: true, example: 'ivan' })
  username!: string | null;

  @ApiPropertyOptional({
    description:
      'Видно только владельцу и ADMIN. Если адрес не указан, значение равно null.',
    type: String,
    nullable: true,
    example: 'ivan@example.com',
  })
  email?: string | null;

  @ApiProperty({ enum: UserRole, example: UserRole.USER })
  role!: UserRole;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}
