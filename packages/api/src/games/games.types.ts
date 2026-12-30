export interface GameForPublisher {
  readonly id: string;
  readonly title: string;
  readonly completionDate: string | Date | null;
  readonly playTimeHours: number | null;
  readonly comment: string | null;
  readonly rating: number | null;
  readonly cover: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface GameForDeveloper {
  readonly id: string;
  readonly title: string;
  readonly completionDate: string | Date | null;
  readonly playTimeHours: number | null;
  readonly comment: string | null;
  readonly rating: number | null;
  readonly cover: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
