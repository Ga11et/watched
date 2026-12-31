import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { UUID_V4_PATTERN } from '../../../common/utils/uuid.util';

export class DeveloperFieldsDto {
  @ApiProperty({
    description: 'Полное название разработчика',
    pattern: '\\S',
    example: 'Larian Studios',
  })
  @Matches(/\S/, { message: 'Название разработчика не может быть пустым' })
  @IsString()
  declare readonly fullName: string;

  @ApiPropertyOptional({
    description: 'Комментарий к разработчику',
    type: String,
    nullable: true,
    example: 'Бельгийская студия видеоигр',
  })
  @IsOptional()
  @IsString()
  declare readonly comment?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    pattern: UUID_V4_PATTERN,
    nullable: true,
    description:
      'Одноразовый UUID v4 собственной загрузки из POST /files. При обновлении пропуск сохраняет логотип, null снимает его',
  })
  @IsOptional()
  @IsUUID('4')
  declare readonly photoId?: string | null;
}
