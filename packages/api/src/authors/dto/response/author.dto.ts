import { ApiProperty } from '@nestjs/swagger';

export class AuthorDto {
  @ApiProperty({ format: 'uuid' })
  declare id: string;

  @ApiProperty({ example: 'Лев Толстой' })
  declare fullName: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '/uploads/authors/92cad744-3fa5-470c-b4f3-908e5249e22e.png',
  })
  declare photo: string | null;

  @ApiProperty({ type: String, nullable: true })
  declare comment: string | null;

  @ApiProperty({ format: 'date-time' })
  declare createdAt: string;

  @ApiProperty({ format: 'date-time' })
  declare updatedAt: string;
}
