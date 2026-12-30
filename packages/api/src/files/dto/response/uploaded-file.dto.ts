import { ApiProperty } from '@nestjs/swagger';

export class UploadedFileDto {
  @ApiProperty({ format: 'uuid', description: 'ID временного файла' })
  id: string;

  @ApiProperty({
    format: 'date-time',
    description: 'До этого момента файл можно привязать к записи',
  })
  expiresAt: string;
}
