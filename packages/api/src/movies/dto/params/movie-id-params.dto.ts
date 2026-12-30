import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class MovieIdParamsDto {
  @ApiProperty({ description: 'ID фильма', format: 'uuid' })
  @IsString()
  id!: string;
}
