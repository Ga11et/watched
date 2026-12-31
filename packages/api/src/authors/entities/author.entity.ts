import { Entity, PrimaryGeneratedColumn, Column, ManyToMany } from 'typeorm';
import { Book } from '../../books/entities/book.entity';

@Entity()
export class Author {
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

  @ManyToMany(() => Book, (book) => book.authors)
  declare books?: Book[];
}
