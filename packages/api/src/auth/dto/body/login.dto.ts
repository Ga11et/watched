import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

@ApiSchema({ additionalProperties: false })
export class LoginDto {
  @ApiProperty({
    description: 'Идентификатор входа (username или email)',
    example: 'testuser',
  })
  @IsString()
  declare readonly identifier: string;

  @ApiProperty({
    description: 'Пароль пользователя',
    example: 'password123',
    minLength: 6,
  })
  @IsString()
  @MinLength(6)
  declare readonly password: string;
}
