import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { UUID_V4_PATTERN } from '../../../common/utils/uuid.util';

export class DirectorFieldsDto {
  @ApiProperty({
    description: 'Полное имя режиссёра',
    pattern: '\\S',
    example: 'Квентин Тарантино',
  })
  @Matches(/\S/, { message: 'Имя режиссёра не может быть пустым' })
  @IsString()
  declare readonly fullName: string;

  @ApiPropertyOptional({
    description: 'Комментарий к режиссёру',
    type: String,
    nullable: true,
    example: 'Американский кинорежиссёр и сценарист',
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
      'Одноразовый UUID v4 собственной загрузки из POST /files. При обновлении пропуск сохраняет фото, null снимает его',
  })
  @IsOptional()
  @IsUUID('4')
  declare readonly photoId?: string | null;
}
