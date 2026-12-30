import { ApiProperty } from '@nestjs/swagger';

export class DeveloperGameDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'The Observatory' })
  title: string;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  completionDate: string | null;

  @ApiProperty({ type: Number, nullable: true })
  playTimeHours: number | null;

  @ApiProperty({ type: String, nullable: true })
  comment: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  rating: number | null;

  @ApiProperty({ type: String, nullable: true })
  cover: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt: string;
}
