export const formatCredits = (value: string) =>
  Number(value).toLocaleString(undefined, { maximumFractionDigits: 6 });
