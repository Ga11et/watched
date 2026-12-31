import { ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';
import { IsOptional, IsString, ValidateIf } from 'class-validator';

@ApiSchema({ additionalProperties: false })
export class UpdateUserDto {
  @ApiPropertyOptional({
    description: 'Отображаемое имя пользователя',
    example: 'New Name',
    minLength: 1,
    maxLength: 255,
  })
  @ValidateIf((dto: UpdateUserDto) => dto.name !== undefined)
  @IsString()
  declare readonly name?: string;

  @ApiPropertyOptional({
    description: 'Уникальный username пользователя',
    type: String,
    example: 'newusername',
    nullable: true,
    minLength: 1,
    maxLength: 50,
    pattern: '^[A-Za-z0-9_]+$',
  })
  @IsOptional()
  @IsString()
  declare readonly username?: string | null;

  @ApiPropertyOptional({
    description: 'Email пользователя',
    type: String,
    format: 'email',
    example: 'user@example.com',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  declare readonly email?: string | null;
}
