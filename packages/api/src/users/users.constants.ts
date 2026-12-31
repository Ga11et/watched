export enum UserRole {
  ADMIN = 'ADMIN',
  USER = 'USER',
  GUEST = 'GUEST',
}

// Общий аккаунт из миграции GuestAccount. Роль GUEST бывает и у личных аккаунтов.
export const GUEST_USER_ID = '5ff55708-c71e-47ee-9394-e70c6661887c';
