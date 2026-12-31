import { ApiProperty } from '@nestjs/swagger';
import { BookAuthorDto } from '../../../authors/dto/response/book-author.dto';

export class BookDto {
  @ApiProperty({ format: 'uuid' })
  declare id: string;

  @ApiProperty({ example: 'Война и мир' })
  declare title: string;

  @ApiProperty({ type: String, nullable: true, example: 'Исторический роман' })
  declare genre: string | null;

  @ApiProperty({ type: 'integer', nullable: true, example: 1225 })
  declare pageCount: number | null;

  @ApiProperty({ type: 'integer', nullable: true, example: 1869 })
  declare publishYear: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '/uploads/books/92cad744-3fa5-470c-b4f3-908e5249e22e.jpg',
  })
  declare cover: string | null;

  @ApiProperty({ type: [BookAuthorDto] })
  declare authors: BookAuthorDto[];

  @ApiProperty({ format: 'date-time' })
  declare createdAt: string;

  @ApiProperty({ format: 'date-time' })
  declare updatedAt: string;
}
