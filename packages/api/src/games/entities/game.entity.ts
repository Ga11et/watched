import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToMany,
  JoinTable,
} from 'typeorm';
import { Publisher } from '../../publishers/entities/publisher.entity';
import { Developer } from '../../developers/entities/developer.entity';

@Entity()
export class Game {
  @PrimaryGeneratedColumn('uuid')
  declare id: string;

  @Column()
  declare title: string;

  @Column({ nullable: true, type: 'date' })
  declare completionDate: string | Date | null;

  @Column({ nullable: true, type: 'real' })
  declare playTimeHours: number | null;

  @Column({ nullable: true, type: 'text' })
  declare comment: string | null;

  @Column({ nullable: true, type: 'int' })
  declare rating: number | null;

  @Column({ nullable: true, type: 'text' })
  declare cover: string | null;

  @ManyToMany(() => Publisher, (publisher) => publisher.games)
  @JoinTable({
    name: 'game_publishers',
    joinColumn: {
      name: 'gameId',
      referencedColumnName: 'id',
    },
    inverseJoinColumn: {
      name: 'publisherId',
      referencedColumnName: 'id',
    },
  })
  declare publishers?: Publisher[];

  @ManyToMany(() => Developer, (developer) => developer.games)
  @JoinTable({
    name: 'game_developers',
    joinColumn: {
      name: 'gameId',
      referencedColumnName: 'id',
    },
    inverseJoinColumn: {
      name: 'developerId',
      referencedColumnName: 'id',
    },
  })
  declare developers?: Developer[];

  @CreateDateColumn()
  declare createdAt: Date;

  @UpdateDateColumn()
  declare updatedAt: Date;
}
