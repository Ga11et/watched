import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('temporary_file')
export class TemporaryFile {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', nullable: true })
  ownerId: string | null;

  @Column({ type: 'text', unique: true })
  path: string;

  @Column({ type: 'timestamptz' })
  expiresAt: Date;
}
