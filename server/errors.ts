export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const unauthorized = () => new ApiError(401, 'AUTH_REQUIRED', 'Please sign in to continue.');
export const notFound = () => new ApiError(404, 'NOT_FOUND', 'This item is not available.');
