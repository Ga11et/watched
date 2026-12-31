import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { UUID_V4_PATTERN } from '../../../common/utils/uuid.util';

const sortFields = ['title', 'genre', 'releaseYear', 'createdAt'] as const;
const sortOrders = ['ASC', 'DESC'] as const;

export class ListMoviesQueryDto {
  @ApiPropertyOptional({
    description: 'Подстрока в названии фильма без учёта регистра',
    pattern: '\\S',
    example: 'Солярис',
  })
  @ValidateIf((dto: ListMoviesQueryDto) => dto.search !== undefined)
  @Matches(/\S/, { message: 'Строка поиска не может быть пустой' })
  @IsString()
  declare readonly search?: string;

  @ApiPropertyOptional({
    description: 'UUID v4 режиссёра. В ответе остаются все режиссёры фильма',
    format: 'uuid',
    pattern: UUID_V4_PATTERN,
  })
  @ValidateIf((dto: ListMoviesQueryDto) => dto.directorId !== undefined)
  @IsUUID('4')
  declare readonly directorId?: string;

  @ApiPropertyOptional({
    description:
      'Поле сортировки. При равенстве значений сортируем по ID по возрастанию',
    enum: sortFields,
    default: 'createdAt',
  })
  @ValidateIf((dto: ListMoviesQueryDto) => dto.sortBy !== undefined)
  @IsIn(sortFields)
  declare readonly sortBy?: (typeof sortFields)[number];

  @ApiPropertyOptional({
    description:
      'По умолчанию DESC по дате добавления. Если задан sortBy, по умолчанию ASC',
    enum: sortOrders,
  })
  @ValidateIf((dto: ListMoviesQueryDto) => dto.sortOrder !== undefined)
  @IsIn(sortOrders)
  declare readonly sortOrder?: (typeof sortOrders)[number];

  @ApiPropertyOptional({
    description:
      'Ограничение числа результатов. По умолчанию выдаются все совпадения',
    type: 'integer',
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
    example: 10,
  })
  @ValidateIf((dto: ListMoviesQueryDto) => dto.limit !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  )
  @Max(Number.MAX_SAFE_INTEGER)
  @Min(1)
  @IsInt()
  declare readonly limit?: number;
}
