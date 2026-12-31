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
import { UUID_V4_PATTERN } from '../../../common/utils/uuid.util';

const maxInteger = 2147483647;

export class BookFieldsDto {
  @ApiProperty({
    description: 'Название книги',
    pattern: '\\S',
    example: 'Война и мир',
  })
  @Matches(/\S/, { message: 'Название не может быть пустым' })
  @IsString()
  declare readonly title: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Роман' })
  @IsOptional()
  @IsString()
  declare readonly genre?: string | null;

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
  declare readonly pageCount?: number | null;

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
  declare readonly publishYear?: number | null;

  @ApiPropertyOptional({
    description:
      'Уникальные UUID v4 авторов. Пропуск сохраняет связи, [] снимает все',
    type: 'array',
    items: { type: 'string', format: 'uuid', pattern: UUID_V4_PATTERN },
    uniqueItems: true,
  })
  @ValidateIf((dto: BookFieldsDto) => dto.authorIds !== undefined)
  @ArrayUnique((id: unknown) =>
    typeof id === 'string' ? id.toLowerCase() : id,
  )
  @IsUUID('4', { each: true })
  @IsArray()
  declare readonly authorIds?: readonly string[];

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    pattern: UUID_V4_PATTERN,
    nullable: true,
    description:
      'Одноразовый UUID v4 собственной загрузки из POST /files. При обновлении пропуск сохраняет обложку, null снимает её',
  })
  @IsOptional()
  @IsUUID('4')
  declare readonly coverId?: string | null;
}
