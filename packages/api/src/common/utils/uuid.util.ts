const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Входные DTO с @IsUUID('4') принимают UUID v4 в любом регистре.
export const UUID_V4_PATTERN =
  '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$';

// Для поиска по пути достаточно общей формы UUID без ограничения версии.
export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}
