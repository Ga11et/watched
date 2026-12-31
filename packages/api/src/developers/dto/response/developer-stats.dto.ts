import { ApiProperty } from '@nestjs/swagger';

export class DeveloperStatsDto {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'Общее количество разработчиков',
  })
  declare total: number;
}
