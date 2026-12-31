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

const sortFields = [
  'title',
  'genre',
  'publishYear',
  'createdAt',
  'authors.fullName',
] as const;
const sortOrders = ['ASC', 'DESC'] as const;

export class ListBooksQueryDto {
  @ApiPropertyOptional({
    description:
      'Подстрока в названии книги без учёта регистра и краевых пробелов запроса',
    pattern: '\\S',
    example: 'Война',
  })
  @ValidateIf((dto: ListBooksQueryDto) => dto.search !== undefined)
  @Matches(/\S/, { message: 'Строка поиска не может быть пустой' })
  @IsString()
  declare readonly search?: string;

  @ApiPropertyOptional({
    description:
      'При сортировке по авторам берём первое имя в выбранном направлении. При равенстве сортируем по ID книги по возрастанию',
    enum: sortFields,
    default: 'title',
  })
  @ValidateIf((dto: ListBooksQueryDto) => dto.sortBy !== undefined)
  @IsIn(sortFields)
  declare readonly sortBy?: (typeof sortFields)[number];

  @ApiPropertyOptional({
    description: 'Направление сортировки',
    enum: sortOrders,
    default: 'ASC',
  })
  @ValidateIf((dto: ListBooksQueryDto) => dto.sortOrder !== undefined)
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
  @ValidateIf((dto: ListBooksQueryDto) => dto.limit !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  )
  @Max(Number.MAX_SAFE_INTEGER)
  @Min(1)
  @IsInt()
  declare readonly limit?: number;

  @ApiPropertyOptional({
    description: 'UUID v4 одного из авторов. В ответе сохраняются все соавторы',
    format: 'uuid',
    pattern: UUID_V4_PATTERN,
  })
  @ValidateIf((dto: ListBooksQueryDto) => dto.authorId !== undefined)
  @IsUUID('4')
  declare readonly authorId?: string;
}
