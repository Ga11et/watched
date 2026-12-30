import { ApiProperty } from '@nestjs/swagger';

export class DirectorDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Квентин Тарантино' })
  fullName: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '/uploads/directors/92cad744-3fa5-470c-b4f3-908e5249e22e.png',
  })
  photo: string | null;

  @ApiProperty({ type: String, nullable: true })
  comment: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt: string;
}
