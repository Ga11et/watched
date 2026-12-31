import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { UserRole } from '../users.constants';

@Entity()
export class User {
  @PrimaryGeneratedColumn('uuid')
  declare id: string;

  @Column({ type: 'text', nullable: true })
  declare username: string | null;

  @Column({ type: 'text', nullable: true })
  declare email: string | null;

  @Column({ type: 'text', select: false })
  declare passwordHash: string;

  @Column({ type: 'text' })
  declare name: string;

  @Column({ type: 'varchar', enum: UserRole, default: UserRole.USER })
  declare role: UserRole;

  @Column({ type: 'boolean', default: true })
  declare isActive: boolean;

  @CreateDateColumn()
  declare createdAt: Date;

  @UpdateDateColumn()
  declare updatedAt: Date;
}
