import { ApiProperty } from '@nestjs/swagger';

export class GamePublisherDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'CD Projekt' })
  fullName: string;

  @ApiProperty({ type: String, nullable: true })
  photo: string | null;

  @ApiProperty({ type: String, nullable: true })
  comment: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt: string;
}
