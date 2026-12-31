import { ApiProperty } from '@nestjs/swagger';
import { UserEntryDto } from './user-entry.dto';

export class UserGameDto extends UserEntryDto {
  @ApiProperty({ format: 'uuid' })
  gameId: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Миллисекунды с начала эпохи Unix',
  })
  playedAt: string | null;

  @ApiProperty({ type: Number, nullable: true })
  playedHours: number | null;
}
