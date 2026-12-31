import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { MovieDirectorDto } from '../../../directors/dto/response/movie-director.dto';

@ApiSchema({ name: 'Movie' })
export class MovieDto {
  @ApiProperty({ format: 'uuid' })
  declare id: string;

  @ApiProperty({ example: 'Интерстеллар' })
  declare title: string;

  @ApiProperty({ type: String, nullable: true })
  declare genre: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  declare releaseYear: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '/uploads/movies/92cad744-3fa5-470c-b4f3-908e5249e22e.png',
  })
  declare poster: string | null;

  @ApiProperty({ type: [MovieDirectorDto] })
  declare directors: MovieDirectorDto[];

  @ApiProperty({ format: 'date-time' })
  declare createdAt: string;

  @ApiProperty({ format: 'date-time' })
  declare updatedAt: string;
}
