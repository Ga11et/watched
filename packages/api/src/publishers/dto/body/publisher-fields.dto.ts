import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Matches } from 'class-validator';

export class PublisherFieldsDto {
  @ApiProperty({
    description: 'Полное название издателя',
    pattern: '\\S',
    example: 'CD Projekt',
  })
  @Matches(/\S/, { message: 'Название издателя не может быть пустым' })
  @IsString()
  fullName: string;

  @ApiPropertyOptional({
    description: 'Комментарий к издателю',
    type: String,
    nullable: true,
    example: 'Польский издатель видеоигр',
  })
  @IsOptional()
  @IsString()
  comment?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'UUID v4 загрузки из POST /files. При обновлении пропуск сохраняет логотип, null снимает его',
  })
  @IsOptional()
  @IsUUID('4')
  photoId?: string | null;
}
