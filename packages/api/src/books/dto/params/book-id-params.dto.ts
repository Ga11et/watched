import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class BookIdParamsDto {
  @ApiProperty({ description: 'ID книги', format: 'uuid' })
  @IsString()
  declare readonly id: string;
}
