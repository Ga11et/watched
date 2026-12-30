import { ApiProperty } from '@nestjs/swagger';
import { DeveloperDto } from './developer.dto';
import { DeveloperGameDto } from './developer-game.dto';

export class DeveloperDetailsDto extends DeveloperDto {
  @ApiProperty({
    type: [DeveloperGameDto],
    description: 'Игры разработчика по возрастанию ID',
  })
  games: DeveloperGameDto[];
}
