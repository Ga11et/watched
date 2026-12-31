import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsString,
  Matches,
  ValidateIf,
} from 'class-validator';
import { UserRole } from '../../users.constants';

export class ListUsersQueryDto {
  @ApiPropertyOptional({
    description:
      'Подстрока в имени или логине без учёта регистра. Для ADMIN поиск включает email.',
    pattern: '\\S',
    example: 'Иван',
  })
  @ValidateIf((dto: ListUsersQueryDto) => dto.search !== undefined)
  @Matches(/\S/, { message: 'Строка поиска не может быть пустой' })
  @IsString()
  declare readonly search?: string;

  @ApiPropertyOptional({
    description: 'Фильтр по роли применяется только для ADMIN',
    enum: UserRole,
  })
  @ValidateIf((dto: ListUsersQueryDto) => dto.role !== undefined)
  @IsEnum(UserRole)
  declare readonly role?: UserRole;

  @ApiPropertyOptional({
    description:
      'Фильтр активности применяется только для ADMIN. Остальные видят только активные профили.',
    type: Boolean,
  })
  @ValidateIf((dto: ListUsersQueryDto) => dto.isActive !== undefined)
  @Transform(({ value }: { value: unknown }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  })
  @IsBoolean({ message: 'Validation failed (boolean string is expected)' })
  declare readonly isActive?: boolean;
}
