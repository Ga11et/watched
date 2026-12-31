import { ApiProperty } from '@nestjs/swagger';

export class BookAuthorDto {
  @ApiProperty({ format: 'uuid' })
  declare id: string;

  @ApiProperty({ example: 'Лев Толстой' })
  declare fullName: string;

  @ApiProperty({ type: String, nullable: true })
  declare photo: string | null;

  @ApiProperty({ type: String, nullable: true })
  declare comment: string | null;

  @ApiProperty({ format: 'date-time' })
  declare createdAt: string;

  @ApiProperty({ format: 'date-time' })
  declare updatedAt: string;
}
