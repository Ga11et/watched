import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class DirectorIdParamsDto {
  @ApiProperty({ description: 'ID режиссёра', format: 'uuid' })
  @IsString()
  id: string;
}
