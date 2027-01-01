import { ApiProperty } from '@nestjs/swagger';
import { DeveloperGameDto } from '../../../games/dto/response/developer-game.dto';
import { DeveloperListItemDto } from './developer-list-item.dto';

export class DeveloperDto extends DeveloperListItemDto {
  @ApiProperty({
    type: [DeveloperGameDto],
    description: 'Игры разработчика по возрастанию ID',
  })
  declare games: DeveloperGameDto[];
}
