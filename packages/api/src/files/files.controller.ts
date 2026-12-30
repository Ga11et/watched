import {
  type CanActivate,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Param,
  Post,
  Req,
  StreamableFile,
  UnsupportedMediaTypeException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
  ApiUnsupportedMediaTypeResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrorDto } from '../common/dto/response/api-error.dto';
import { UploadFileDto } from './dto/body/upload-file.dto';
import { FileIdParamsDto } from './dto/params/file-id-params.dto';
import { UploadedFileDto } from './dto/response/uploaded-file.dto';
import { PRIVATE_UPLOADS_DIRECTORY } from './files.constants';
import { canUploadFile } from './files.policy';
import { FilesService } from './files.service';

type UploadRequest = Request & { user: AuthUser };

// Проверяем роль до записи файла на диск.
const uploadAccess: CanActivate = {
  canActivate(context) {
    const request = context.switchToHttp().getRequest<UploadRequest>();
    if (!canUploadFile(request.user))
      throw new ForbiddenException('Access denied');
    if (!request.is('multipart/form-data')) {
      throw new UnsupportedMediaTypeException('Ожидается multipart/form-data');
    }
    return true;
  },
};

@ApiTags('files')
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post()
  @UseGuards(uploadAccess)
  @UseInterceptors(
    FileInterceptor('file', {
      dest: PRIVATE_UPLOADS_DIRECTORY,
      limits: { files: 1, fields: 0 },
    }),
  )
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Загрузить файл',
    description:
      'USER и ADMIN могут загрузить один файл любого формата и размера. Привязать его может только загрузивший пользователь в течение 24 часов.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: UploadFileDto })
  @ApiCreatedResponse({ type: UploadedFileDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'Некорректная форма',
  })
  @ApiUnauthorizedResponse({
    type: ApiErrorDto,
    description: 'Требуется активная сессия',
  })
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Гостям загрузка запрещена',
  })
  @ApiUnsupportedMediaTypeResponse({
    type: ApiErrorDto,
    description: 'Ожидается multipart/form-data',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'Нет файла',
  })
  upload(
    @Req() request: UploadRequest,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<UploadedFileDto> {
    return this.files.upload(request.user.id, file);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', 'sandbox')
  @ApiOperation({ summary: 'Получить прикреплённый файл без авторизации' })
  @ApiOkResponse({
    content: {
      'image/*': { schema: { type: 'string', format: 'binary' } },
      'application/octet-stream': {
        schema: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'Прикреплённый файл не найден',
  })
  async read(@Param() { id }: FileIdParamsDto): Promise<StreamableFile> {
    const file = await this.files.read(id);
    return new StreamableFile(file.stream, {
      type: file.contentType.startsWith('image/')
        ? file.contentType
        : 'application/octet-stream',
      length: file.size,
    });
  }
}
