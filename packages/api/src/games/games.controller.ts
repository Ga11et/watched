import {
  Body,
  Controller,
  Delete,
  Get,
  InternalServerErrorException,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  UnprocessableEntityException,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiForbiddenResponse,
  ApiInternalServerErrorResponse,
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
  ApiQuery,
  ApiConsumes,
} from '@nestjs/swagger';
import { ApiBearerSession } from '../auth/auth.decorators';
import { ApiErrorDto } from '../common/dto/response/api-error.dto';
import { CreateGameAction } from './actions/create-game.action';
import { DeleteGameAction } from './actions/delete-game.action';
import { UpdateGameAction } from './actions/update-game.action';
import { CreateGameDto } from './dto/create-game.dto';
import { GameStatsDto } from './dto/response/game-stats.dto';
import { GameDto } from './dto/response/game.dto';
import { UpdateGameDto } from './dto/update-game.dto';
import { adminOnlyGuard } from './games.guards';
import { GamesService } from './games.service';
import type { GameCover } from './games.types';

function gameCover(file?: Express.Multer.File): GameCover | null {
  return file ? { originalName: file.originalname, buffer: file.buffer } : null;
}

@ApiTags('games')
@ApiBearerSession()
@ApiInternalServerErrorResponse({
  type: ApiErrorDto,
  description: 'Ошибка сервера',
})
@Controller('games')
export class GamesController {
  constructor(
    private readonly gamesService: GamesService,
    private readonly createGame: CreateGameAction,
    private readonly updateGame: UpdateGameAction,
    private readonly deleteGame: DeleteGameAction,
  ) {}

  @Post()
  @UseGuards(adminOnlyGuard)
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Требуются права администратора',
  })
  @UseInterceptors(FileInterceptor('cover'))
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiOperation({
    summary: 'Создать новую игру',
    description: 'Создает игру в справочнике с возможностью загрузки обложки',
  })
  @ApiResponse({
    status: 201,
    description: 'Игра создана',
    type: GameDto,
  })
  @ApiResponse({
    status: 422,
    type: ApiErrorDto,
    description: 'Ошибка валидации данных игры',
  })
  @ApiBody({ type: CreateGameDto })
  async create(
    @Body() createGameDto: CreateGameDto,
    @UploadedFile() cover?: Express.Multer.File,
  ): Promise<GameDto> {
    const result = await this.createGame.execute({
      ...createGameDto,
      cover: gameCover(cover),
    });
    if (result.status === 'success') return result.details;
    if (result.details.code === 'invalid') {
      throw new UnprocessableEntityException({
        message: result.message,
        violations: result.details.violations,
      });
    }
    throw new InternalServerErrorException('Internal server error');
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Получить статистику игр',
    description: 'Возвращает общую статистику по играм',
  })
  @ApiResponse({
    status: 200,
    description: 'Статистика игр',
    type: GameStatsDto,
  })
  getStats(): Promise<GameStatsDto> {
    return this.gamesService.getStats();
  }

  @Get()
  @ApiOperation({
    summary: 'Получить список всех игр',
    description: 'Возвращает все игры из справочника с возможностью сортировки',
  })
  @ApiResponse({
    status: 200,
    description: 'Список игр',
    type: [GameDto],
  })
  @ApiQuery({
    name: 'sortBy',
    description: 'Поле сортировки',
    required: false,
    enum: ['title', 'completionDate', 'rating', 'playTimeHours', 'createdAt'],
  })
  @ApiQuery({
    name: 'sortOrder',
    description: 'Порядок сортировки',
    required: false,
    enum: ['ASC', 'DESC'],
  })
  @ApiQuery({
    name: 'limit',
    description: 'Ограничение количества результатов',
    required: false,
    type: Number,
  })
  findAll(
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: 'ASC' | 'DESC',
    @Query('limit') limit?: string,
  ): Promise<GameDto[]> {
    return this.gamesService.findAll(sortBy, sortOrder, limit);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Получить игру по ID',
    description: 'Возвращает конкретную игру из справочника',
  })
  @ApiParam({
    name: 'id',
    description: 'ID игры',
    example: '550e8400-e29b-41d4-a716-446655440001',
  })
  @ApiResponse({
    status: 200,
    description: 'Информация об игре',
    type: GameDto,
  })
  @ApiResponse({
    status: 404,
    type: ApiErrorDto,
    description: 'Игра не найдена',
  })
  async findOne(@Param('id') id: string): Promise<GameDto> {
    return this.gamesService.findOne(id);
  }

  @Put(':id')
  @UseGuards(adminOnlyGuard)
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Требуются права администратора',
  })
  @UseInterceptors(FileInterceptor('cover'))
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiOperation({
    summary: 'Обновить игру',
    description: 'Обновляет игру в справочнике с возможностью замены обложки',
  })
  @ApiParam({
    name: 'id',
    description: 'ID игры',
  })
  @ApiResponse({
    status: 200,
    description: 'Игра обновлена',
    type: GameDto,
  })
  @ApiResponse({
    status: 404,
    type: ApiErrorDto,
    description: 'Игра не найдена',
  })
  @ApiResponse({
    status: 422,
    type: ApiErrorDto,
    description: 'Ошибка валидации данных игры',
  })
  @ApiBody({ type: UpdateGameDto })
  async update(
    @Param('id') id: string,
    @Body() updateGameDto: UpdateGameDto,
    @UploadedFile() cover?: Express.Multer.File,
  ): Promise<GameDto> {
    const result = await this.updateGame.execute({
      ...updateGameDto,
      gameId: id,
      cover: gameCover(cover),
    });
    if (result.status === 'success') return result.details;
    if (result.details.code === 'game_not_found') {
      throw new NotFoundException(result.message);
    }
    if (result.details.code === 'invalid') {
      throw new UnprocessableEntityException({
        message: result.message,
        violations: result.details.violations,
      });
    }
    throw new InternalServerErrorException('Internal server error');
  }

  @Delete(':id')
  @UseGuards(adminOnlyGuard)
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'Требуются права администратора',
  })
  @ApiOperation({
    summary: 'Удалить игру',
    description: 'Удаляет игру из справочника',
  })
  @ApiParam({
    name: 'id',
    description: 'ID игры',
  })
  @ApiResponse({
    status: 200,
    description: 'Игра удалена',
  })
  @ApiResponse({
    status: 404,
    type: ApiErrorDto,
    description: 'Игра не найдена',
  })
  async remove(@Param('id') id: string): Promise<void> {
    const result = await this.deleteGame.execute({ gameId: id });
    if (result.status === 'success') return;
    if (result.details.code === 'game_not_found') {
      throw new NotFoundException(result.message);
    }
    throw new InternalServerErrorException('Internal server error');
  }
}
