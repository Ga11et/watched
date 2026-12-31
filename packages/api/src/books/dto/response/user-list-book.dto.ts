import { ApiProperty } from '@nestjs/swagger';

export class UserListBookDto {
  @ApiProperty({ format: 'uuid' })
  declare id: string;

  @ApiProperty({ type: String })
  declare title: string;

  @ApiProperty({ type: String, nullable: true })
  declare genre: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  declare pageCount: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  declare publishYear: number | null;

  @ApiProperty({ type: String, nullable: true })
  declare cover: string | null;

  @ApiProperty({ format: 'date-time' })
  declare createdAt: string;

  @ApiProperty({ format: 'date-time' })
  declare updatedAt: string;
}
