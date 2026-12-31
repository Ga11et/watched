import { ApiProperty } from '@nestjs/swagger';

export class AuthorStatsDto {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'Общее количество авторов',
  })
  declare total: number;
}
