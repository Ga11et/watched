import { ApiProperty } from '@nestjs/swagger';

export class PublisherStatsDto {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'Общее количество издателей',
  })
  total: number;
}
