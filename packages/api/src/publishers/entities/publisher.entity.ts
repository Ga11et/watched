import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToMany,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Game } from '../../games/entities/game.entity';

@Entity()
export class Publisher {
  @PrimaryGeneratedColumn('uuid')
  declare id: string;

  @Column()
  declare fullName: string;

  @Column({ nullable: true, type: 'text' })
  declare photo: string | null;

  @Column({ nullable: true, type: 'text' })
  declare comment: string | null;

  @CreateDateColumn()
  declare createdAt: Date;

  @UpdateDateColumn()
  declare updatedAt: Date;

  @ManyToMany(() => Game, (game) => game.publishers)
  declare games?: Game[];
}
