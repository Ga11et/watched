import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { UserEntryDto } from './user-entry.dto';
import { UserListMovieDto } from '../../../movies/dto/response/user-list-movie.dto';

// Сохраняем имя схемы, которое использовали клиенты до выделения DTO.
@ApiSchema({ name: 'UserMovie' })
export class UserMovieDto extends UserEntryDto {
  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  watchedAt: string | null;

  @ApiProperty({ type: UserListMovieDto })
  movie: UserListMovieDto;
}
