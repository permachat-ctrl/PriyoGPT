// Only public identities leave the backend. Provider identifiers live in server configuration.
export const models = [
  { id: 'standard', name: 'PriyoGPT', description: 'Everyday AI assistance.', multiplier: 1 },
  {
    id: 'pro',
    name: 'PriyoGPT Pro',
    description: 'Advanced reasoning and programming.',
    multiplier: 3,
  },
  {
    id: 'max',
    name: 'PriyoGPT Max',
    description: 'High-capability AI assistance for demanding tasks.',
    multiplier: 6,
  },
] as const;

export type ModelId = (typeof models)[number]['id'];
export const isModelId = (value: unknown): value is ModelId =>
  models.some((model) => model.id === value);
