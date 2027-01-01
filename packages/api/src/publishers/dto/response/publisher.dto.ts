import { ApiProperty } from '@nestjs/swagger';
import { PublisherGameDto } from '../../../games/dto/response/publisher-game.dto';
import { PublisherListItemDto } from './publisher-list-item.dto';

export class PublisherDto extends PublisherListItemDto {
  @ApiProperty({
    type: [PublisherGameDto],
    description: 'Игры издателя по возрастанию ID',
  })
  declare games: PublisherGameDto[];
}
