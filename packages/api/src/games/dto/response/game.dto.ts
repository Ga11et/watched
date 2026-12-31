import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { GameDeveloperDto } from '../../../developers/dto/response/game-developer.dto';
import { GamePublisherDto } from '../../../publishers/dto/response/game-publisher.dto';

@ApiSchema({ name: 'Game' })
export class GameDto {
  @ApiProperty({ format: 'uuid' })
  declare id: string;

  @ApiProperty({ example: 'Hades' })
  declare title: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'При чтении — дата YYYY-MM-DD. При записи новой даты — время в ISO 8601.',
  })
  declare completionDate: string | null;

  @ApiProperty({ type: Number, nullable: true })
  declare playTimeHours: number | null;

  @ApiProperty({ type: String, nullable: true })
  declare comment: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  declare rating: number | null;

  @ApiProperty({ type: String, nullable: true })
  declare cover: string | null;

  @ApiProperty({ type: [GamePublisherDto] })
  declare publishers: GamePublisherDto[];

  @ApiProperty({ type: [GameDeveloperDto] })
  declare developers: GameDeveloperDto[];

  @ApiProperty({ format: 'date-time' })
  declare createdAt: string;

  @ApiProperty({ format: 'date-time' })
  declare updatedAt: string;
}
