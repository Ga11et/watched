import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export class MovieFieldsDto {
  @ApiProperty({
    description: 'Название фильма с сохранением регистра и пробелов',
    example: 'Интерстеллар',
    pattern: '\\S',
  })
  @Matches(/\S/, { message: 'Название не может быть пустым' })
  @IsString()
  title!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Драма' })
  @IsOptional()
  @IsString()
  genre?: string | null;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: -2147483648,
    maximum: 2147483647,
    nullable: true,
    example: 2014,
  })
  @IsOptional()
  @Max(2147483647)
  @Min(-2147483648)
  @IsInt()
  releaseYear?: number | null;

  @ApiPropertyOptional({
    description:
      'ID собственной загрузки из POST /files. Пропуск сохраняет постер, null снимает его',
    type: String,
    format: 'uuid',
    nullable: true,
  })
  @IsOptional()
  @IsUUID('4')
  posterId?: string | null;

  @ApiPropertyOptional({
    description:
      'Полный набор ID режиссёров. Пропуск сохраняет связи, [] снимает все',
    type: 'array',
    items: { type: 'string', format: 'uuid' },
    uniqueItems: true,
  })
  @ValidateIf((dto: MovieFieldsDto) => dto.directorIds !== undefined)
  @ArrayUnique((id: unknown) =>
    typeof id === 'string' ? id.toLowerCase() : id,
  )
  @IsUUID('4', { each: true })
  @IsArray()
  directorIds?: string[];
}
