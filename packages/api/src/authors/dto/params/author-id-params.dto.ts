import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class AuthorIdParamsDto {
  @ApiProperty({ description: 'ID автора', format: 'uuid' })
  @IsString()
  declare readonly id: string;
}
