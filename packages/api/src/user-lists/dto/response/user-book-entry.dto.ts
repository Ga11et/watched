import { ApiProperty } from '@nestjs/swagger';
import { UserEntryDto } from './user-entry.dto';

export class UserBookEntryDto extends UserEntryDto {
  @ApiProperty({ format: 'uuid' })
  declare bookId: string;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  declare readAt: string | null;
}
