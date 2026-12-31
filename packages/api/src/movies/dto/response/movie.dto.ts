import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { MovieDirectorDto } from '../../../directors/dto/response/movie-director.dto';

@ApiSchema({ name: 'Movie' })
export class MovieDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Интерстеллар' })
  title!: string;

  @ApiProperty({ type: String, nullable: true })
  genre!: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  releaseYear!: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '/uploads/movies/92cad744-3fa5-470c-b4f3-908e5249e22e.png',
  })
  poster!: string | null;

  @ApiProperty({ type: [MovieDirectorDto] })
  directors!: MovieDirectorDto[];

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}
