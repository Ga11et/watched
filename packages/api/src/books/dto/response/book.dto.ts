import { ApiProperty } from '@nestjs/swagger';
import { BookAuthorDto } from '../../../authors/dto/response/book-author.dto';

export class BookDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Война и мир' })
  title: string;

  @ApiProperty({ type: String, nullable: true, example: 'Исторический роман' })
  genre: string | null;

  @ApiProperty({ type: 'integer', nullable: true, example: 1225 })
  pageCount: number | null;

  @ApiProperty({ type: 'integer', nullable: true, example: 1869 })
  publishYear: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '/uploads/books/92cad744-3fa5-470c-b4f3-908e5249e22e.jpg',
  })
  cover: string | null;

  @ApiProperty({ type: [BookAuthorDto] })
  authors: BookAuthorDto[];

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt: string;
}
