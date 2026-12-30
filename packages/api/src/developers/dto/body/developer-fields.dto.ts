import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Matches } from 'class-validator';

export class DeveloperFieldsDto {
  @ApiProperty({
    description: 'Полное название разработчика',
    pattern: '\\S',
    example: 'Larian Studios',
  })
  @Matches(/\S/, { message: 'Название разработчика не может быть пустым' })
  @IsString()
  fullName: string;

  @ApiPropertyOptional({
    description: 'Комментарий к разработчику',
    type: String,
    nullable: true,
    example: 'Бельгийская студия видеоигр',
  })
  @IsOptional()
  @IsString()
  comment?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Одноразовый UUID v4 собственной загрузки из POST /files. При обновлении пропуск сохраняет логотип, null снимает его',
  })
  @IsOptional()
  @IsUUID('4')
  photoId?: string | null;
}
