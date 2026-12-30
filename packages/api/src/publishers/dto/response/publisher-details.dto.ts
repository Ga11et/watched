import { ApiProperty } from '@nestjs/swagger';
import { GameDto } from '../../../games/dto/response/game.dto';
import { PublisherDto } from './publisher.dto';

export class PublisherDetailsDto extends PublisherDto {
  @ApiProperty({ type: [GameDto] })
  games: GameDto[];
}
