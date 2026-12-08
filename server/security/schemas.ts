export const text = (minLength: number, maxLength: number) => ({
  type: 'string',
  minLength,
  maxLength,
});
export const usernameSchema = { ...text(3, 32), pattern: '^[A-Za-z0-9_]{3,32}$' };
export const passwordSchema = text(1, 256);
export const modelSchema = { type: 'string', enum: ['standard', 'pro', 'max'] };
export const object = (
  properties: Record<string, unknown>,
  required = Object.keys(properties),
) => ({ type: 'object', properties, required, additionalProperties: false });
export const idParams = object({ id: { ...text(1, 80), pattern: '^[A-Za-z0-9-]+$' } });
