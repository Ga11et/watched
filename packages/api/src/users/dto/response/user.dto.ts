import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole } from '../../users.constants';

export class UserDto {
  @ApiProperty({ format: 'uuid' })
  declare id: string;

  @ApiProperty({ example: 'Иван Иванов' })
  declare name: string;

  @ApiProperty({ type: String, nullable: true, example: 'ivan' })
  declare username: string | null;

  @ApiPropertyOptional({
    description:
      'Видно только владельцу и ADMIN. Если адрес не указан, значение равно null.',
    type: String,
    nullable: true,
    example: 'ivan@example.com',
  })
  declare email?: string | null;

  @ApiProperty({ enum: UserRole, example: UserRole.USER })
  declare role: UserRole;

  @ApiProperty({ example: true })
  declare isActive: boolean;

  @ApiProperty({ format: 'date-time' })
  declare createdAt: string;

  @ApiProperty({ format: 'date-time' })
  declare updatedAt: string;
}
