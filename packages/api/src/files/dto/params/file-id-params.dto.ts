import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class FileIdParamsDto {
  @ApiProperty({ description: 'ID прикреплённого файла', format: 'uuid' })
  @IsString()
  id: string;
}
