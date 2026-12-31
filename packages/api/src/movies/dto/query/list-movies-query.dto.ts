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
  search?: string;

  @ApiPropertyOptional({
    description: 'ID режиссёра. В ответе остаются все режиссёры фильма',
    format: 'uuid',
  })
  @ValidateIf((dto: ListMoviesQueryDto) => dto.directorId !== undefined)
  @IsUUID('4')
  directorId?: string;

  @ApiPropertyOptional({
    description:
      'Поле сортировки. При равенстве значений сортируем по ID по возрастанию',
    enum: sortFields,
    default: 'createdAt',
  })
  @ValidateIf((dto: ListMoviesQueryDto) => dto.sortBy !== undefined)
  @IsIn(sortFields)
  sortBy?: (typeof sortFields)[number];

  @ApiPropertyOptional({
    description:
      'По умолчанию DESC по дате добавления. Если задан sortBy, по умолчанию ASC',
    enum: sortOrders,
  })
  @ValidateIf((dto: ListMoviesQueryDto) => dto.sortOrder !== undefined)
  @IsIn(sortOrders)
  sortOrder?: (typeof sortOrders)[number];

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
  limit?: number;
}
