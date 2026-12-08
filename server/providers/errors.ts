import { ApiError } from '../errors.ts';

/** The gateway rejected the request before generation or no connection was established. */
export class ProviderRejectedError extends ApiError {
  readonly confirmedUnbilled = true;
}
