import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '../../users.constants';

export class AuthUserDto {
  @ApiProperty({ format: 'uuid' })
  declare id: string;

  @ApiProperty({ type: String, nullable: true, example: 'ivan' })
  declare username: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'ivan@example.com' })
  declare email: string | null;

  @ApiProperty({ example: 'Иван Иванов' })
  declare name: string;

  @ApiProperty({ enum: UserRole, example: UserRole.USER })
  declare role: UserRole;

  @ApiProperty({ example: true })
  declare isActive: boolean;

  @ApiProperty({ format: 'date-time' })
  declare createdAt: string;

  @ApiProperty({ format: 'date-time' })
  declare updatedAt: string;
}
