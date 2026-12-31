import { ApiProperty } from '@nestjs/swagger';

export class GameDeveloperDto {
  @ApiProperty({ format: 'uuid' })
  declare id: string;

  @ApiProperty({ example: 'Larian Studios' })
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
