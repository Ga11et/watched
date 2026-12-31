import { ApiProperty } from '@nestjs/swagger';

export class UserListBookDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ type: String })
  title: string;

  @ApiProperty({ type: String, nullable: true })
  genre: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  pageCount: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  publishYear: number | null;

  @ApiProperty({ type: String, nullable: true })
  cover: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt: string;
}
