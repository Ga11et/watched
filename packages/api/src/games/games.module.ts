import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DevelopersModule } from '../developers/developers.module';
import { PublishersModule } from '../publishers/publishers.module';
import { CreateGameAction } from './actions/create-game.action';
import { DeleteGameAction } from './actions/delete-game.action';
import { UpdateGameAction } from './actions/update-game.action';
import { Game } from './entities/game.entity';
import { GamesController } from './games.controller';
import { GamesRepository } from './games.repository';
import { GamesService } from './games.service';
import { CheckGameCompaniesQuery } from './queries/check-game-companies.query';

@Module({
  imports: [
    TypeOrmModule.forFeature([Game]),
    DevelopersModule,
    PublishersModule,
  ],
  controllers: [GamesController],
  providers: [
    GamesRepository,
    GamesService,
    CheckGameCompaniesQuery,
    CreateGameAction,
    UpdateGameAction,
    DeleteGameAction,
  ],
})
export class GamesModule {}
