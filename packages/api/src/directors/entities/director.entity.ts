import { Entity, PrimaryGeneratedColumn, Column, ManyToMany } from 'typeorm';
import { Movie } from '../../movies/entities/movie.entity';

@Entity()
export class Director {
  @PrimaryGeneratedColumn('uuid')
  declare id: string;

  @Column()
  declare fullName: string;

  @Column({ nullable: true, type: 'text' })
  declare photo: string | null;

  @Column({ nullable: true, type: 'text' })
  declare comment: string | null;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  declare createdAt: Date;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  declare updatedAt: Date;

  @ManyToMany(() => Movie, (movie) => movie.directors)
  declare movies?: Movie[];
}
