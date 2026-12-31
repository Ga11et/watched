import { ApiProperty } from '@nestjs/swagger';
import { AuthUserDto } from '../../../users/dto/response/auth-user.dto';

export class AuthResponseDto {
  @ApiProperty({
    description: 'Токен авторизации',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  })
  declare token: string;

  @ApiProperty({
    description: 'Данные пользователя',
    type: () => AuthUserDto,
  })
  declare user: AuthUserDto;
}
