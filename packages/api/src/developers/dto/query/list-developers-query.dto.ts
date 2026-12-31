import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsString,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

const sortFields = ['fullName', 'createdAt'] as const;
const sortOrders = ['ASC', 'DESC'] as const;

export class ListDevelopersQueryDto {
  @ApiPropertyOptional({
    description: 'Подстрока в названии разработчика без учёта регистра',
    pattern: '\\S',
    example: 'Larian',
  })
  @ValidateIf((dto: ListDevelopersQueryDto) => dto.search !== undefined)
  @Matches(/\S/, { message: 'Строка поиска не может быть пустой' })
  @IsString()
  declare readonly search?: string;

  @ApiPropertyOptional({
    description: 'Поле сортировки. При равенстве значений сортируем по ID',
    enum: sortFields,
    default: 'fullName',
  })
  @ValidateIf((dto: ListDevelopersQueryDto) => dto.sortBy !== undefined)
  @IsIn(sortFields)
  declare readonly sortBy?: (typeof sortFields)[number];

  @ApiPropertyOptional({
    description: 'Направление сортировки',
    enum: sortOrders,
    default: 'ASC',
  })
  @ValidateIf((dto: ListDevelopersQueryDto) => dto.sortOrder !== undefined)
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
  @ValidateIf((dto: ListDevelopersQueryDto) => dto.limit !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  )
  @Max(Number.MAX_SAFE_INTEGER)
  @Min(1)
  @IsInt()
  declare readonly limit?: number;
}
