import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '../../users.constants';

export class AuthUserDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, nullable: true, example: 'ivan' })
  username!: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'ivan@example.com' })
  email!: string | null;

  @ApiProperty({ example: 'Иван Иванов' })
  name!: string;

  @ApiProperty({ enum: UserRole, example: UserRole.USER })
  role!: UserRole;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}
