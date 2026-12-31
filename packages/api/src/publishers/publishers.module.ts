import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FilesModule } from '../files/files.module';
import { CreatePublisherAction } from './actions/create-publisher.action';
import { DeletePublisherAction } from './actions/delete-publisher.action';
import { UpdatePublisherAction } from './actions/update-publisher.action';
import { PublishersForGamesService } from './publishers-for-games.service';
import { PublishersController } from './publishers.controller';
import { PublishersRepository } from './publishers.repository';
import { PublishersService } from './publishers.service';
import { Publisher } from './entities/publisher.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Publisher]), FilesModule],
  controllers: [PublishersController],
  providers: [
    PublishersRepository,
    PublishersService,
    PublishersForGamesService,
    CreatePublisherAction,
    UpdatePublisherAction,
    DeletePublisherAction,
  ],
  exports: [PublishersForGamesService],
})
export class PublishersModule {}
