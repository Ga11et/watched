import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class DeveloperIdParamsDto {
  @ApiProperty({ description: 'ID разработчика', format: 'uuid' })
  @IsString()
  declare readonly id: string;
}
