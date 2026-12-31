import { ApiProperty } from '@nestjs/swagger';

export class PublisherGameDto {
  @ApiProperty({ format: 'uuid' })
  declare id: string;

  @ApiProperty()
  declare title: string;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  declare completionDate: string | null;

  @ApiProperty({ type: Number, nullable: true })
  declare playTimeHours: number | null;

  @ApiProperty({ type: String, nullable: true })
  declare comment: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  declare rating: number | null;

  @ApiProperty({ type: String, nullable: true })
  declare cover: string | null;

  @ApiProperty({ format: 'date-time' })
  declare createdAt: string;

  @ApiProperty({ format: 'date-time' })
  declare updatedAt: string;
}
