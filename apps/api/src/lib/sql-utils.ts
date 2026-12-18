/**
 * Escapes PostgreSQL LIKE/ILIKE metacharacters (`%`, `_`, `\`) so user input
 * is matched literally inside `%...%` patterns.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
