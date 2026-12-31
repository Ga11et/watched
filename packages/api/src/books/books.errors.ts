// Сигналы для отката транзакции. Action переводит их в типизированный результат.
export class BookInUseError extends Error {}
export class AuthorsNotFoundError extends Error {}
