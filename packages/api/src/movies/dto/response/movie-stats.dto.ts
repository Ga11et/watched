import { ApiProperty } from '@nestjs/swagger';

export class MovieStatsDto {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'Общее количество фильмов',
  })
  declare total: number;

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'Фильмы, добавленные в текущем месяце по createdAt в UTC',
  })
  declare thisMonth: number;
}
