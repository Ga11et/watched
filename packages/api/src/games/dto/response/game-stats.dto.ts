import { ApiProperty } from '@nestjs/swagger';

export class GameStatsDto {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'Общее количество игр',
  })
  declare total: number;

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'Игр с датой прохождения с начала месяца',
  })
  declare thisMonth: number;

  @ApiProperty({
    description: 'Средняя оценка. Если оценок нет, возвращается ноль',
  })
  declare avgRating: number;
}
