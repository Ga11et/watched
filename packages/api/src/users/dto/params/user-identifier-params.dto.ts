import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class UserIdentifierParamsDto {
  @ApiProperty({
    description:
      'UUID или логин без учёта регистра. Строка в формате UUID всегда обозначает ID.',
  })
  @IsString()
  declare readonly identifier: string;
}
