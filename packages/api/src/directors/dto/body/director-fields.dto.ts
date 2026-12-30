import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Matches } from 'class-validator';

export class DirectorFieldsDto {
  @ApiProperty({
    description: 'Полное имя режиссёра',
    pattern: '\\S',
    example: 'Квентин Тарантино',
  })
  @Matches(/\S/, { message: 'Имя режиссёра не может быть пустым' })
  @IsString()
  fullName: string;

  @ApiPropertyOptional({
    description: 'Комментарий к режиссёру',
    type: String,
    nullable: true,
    example: 'Американский кинорежиссёр и сценарист',
  })
  @IsOptional()
  @IsString()
  comment?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'UUID v4 загрузки из POST /files. При обновлении пропуск сохраняет фото, null снимает его',
  })
  @IsOptional()
  @IsUUID('4')
  photoId?: string | null;
}
