import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class PublisherIdParamsDto {
  @ApiProperty({ description: 'ID издателя', format: 'uuid' })
  @IsString()
  declare readonly id: string;
}
