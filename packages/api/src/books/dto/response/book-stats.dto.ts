import { ApiProperty } from '@nestjs/swagger';

export class BookStatsDto {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'Общее количество книг',
  })
  total: number;

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'Книги, добавленные в текущем месяце по createdAt в UTC',
  })
  thisMonth: number;
}
