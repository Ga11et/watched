import { ApiProperty } from '@nestjs/swagger';

export class DirectorStatsDto {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'Общее количество режиссёров',
  })
  declare total: number;
}
