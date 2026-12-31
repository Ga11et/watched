import { ApiProperty } from '@nestjs/swagger';
import { DeveloperGameDto } from '../../../games/dto/response/developer-game.dto';
import { DeveloperDto } from './developer.dto';

export class DeveloperDetailsDto extends DeveloperDto {
  @ApiProperty({
    type: [DeveloperGameDto],
    description: 'Игры разработчика по возрастанию ID',
  })
  declare games: DeveloperGameDto[];
}
