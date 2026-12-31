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

const maxInteger = 2147483647;

export class BookFieldsDto {
  @ApiProperty({
    description: 'Название книги',
    pattern: '\\S',
    example: 'Война и мир',
  })
  @Matches(/\S/, { message: 'Название не может быть пустым' })
  @IsString()
  title: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Роман' })
  @IsOptional()
  @IsString()
  genre?: string | null;

  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: 0,
    maximum: maxInteger,
    example: 1225,
  })
  @IsOptional()
  @Max(maxInteger)
  @Min(0)
  @IsInt()
  pageCount?: number | null;

  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: 0,
    maximum: maxInteger,
    example: 1869,
  })
  @IsOptional()
  @Max(maxInteger)
  @Min(0)
  @IsInt()
  publishYear?: number | null;

  @ApiPropertyOptional({
    description: 'Уникальные ID авторов. Пустой массив снимает все связи',
    type: 'array',
    items: { type: 'string', format: 'uuid' },
    uniqueItems: true,
  })
  @ValidateIf((dto: BookFieldsDto) => dto.authorIds !== undefined)
  @ArrayUnique((id: unknown) =>
    typeof id === 'string' ? id.toLowerCase() : id,
  )
  @IsUUID('4', { each: true })
  @IsArray()
  authorIds?: string[];

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'ID загрузки из POST /files. При обновлении пропуск сохраняет обложку, null снимает её',
  })
  @IsOptional()
  @IsUUID('4')
  coverId?: string | null;
}
