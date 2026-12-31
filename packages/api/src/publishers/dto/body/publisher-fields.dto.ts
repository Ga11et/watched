import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { UUID_V4_PATTERN } from '../../../common/utils/uuid.util';

export class PublisherFieldsDto {
  @ApiProperty({
    description: 'Полное название издателя',
    pattern: '\\S',
    example: 'CD Projekt',
  })
  @Matches(/\S/, { message: 'Название издателя не может быть пустым' })
  @IsString()
  declare readonly fullName: string;

  @ApiPropertyOptional({
    description: 'Комментарий к издателю',
    type: String,
    nullable: true,
    example: 'Польский издатель видеоигр',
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
