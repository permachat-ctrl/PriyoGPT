export class AccountError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export async function accountRequest<T>(
  path: string,
  body?: object,
  csrfToken?: string | null,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api' + path, {
      method: body ? 'POST' : 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
      headers: body
        ? {
            'Content-Type': 'application/json',
            ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
          }
        : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new AccountError(
      'UNAVAILABLE',
      'The account service could not be reached. Please try again.',
    );
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new AccountError(
      result?.error?.code || 'UNAVAILABLE',
      result?.error?.message || 'The account service is unavailable. Please try again.',
    );
  }
  return result as T;
}
