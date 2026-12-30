import { ApiProperty } from '@nestjs/swagger';
import { PublisherGameDto } from '../../../games/dto/response/publisher-game.dto';
import { PublisherDto } from './publisher.dto';

export class PublisherDetailsDto extends PublisherDto {
  @ApiProperty({ type: [PublisherGameDto] })
  games: PublisherGameDto[];
}
