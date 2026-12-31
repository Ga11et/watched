import { ApiProperty } from '@nestjs/swagger';
import { UserEntryDto } from './user-entry.dto';

export class UserSeriesDto extends UserEntryDto {
  @ApiProperty({ format: 'uuid' })
  seriesId: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Миллисекунды с начала эпохи Unix',
  })
  watchedAt: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  seasonsWatched: number | null;
}
