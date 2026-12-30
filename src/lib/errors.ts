export class ApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, status = 400, message?: string) {
    super(message || code);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export function isApiError(err: unknown): err is ApiError {
  return err instanceof ApiError;
}

/** Extracts a stable error code from an unknown thrown value. */
export function errorCode(err: unknown): string {
  if (err instanceof ApiError) return err.code;
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
    const code = (err as { code: string }).code;
    if (KNOWN_CODES.has(code)) return code;
  }
  if (err instanceof TypeError) return 'network';
  return 'unknown';
}

export const KNOWN_CODES = new Set([
  'not_authenticated',
  'invalid_credentials',
  'email_taken',
  'weak_password',
  'invalid_email',
  'invalid_name',
  'invalid_title',
  'invalid_description',
  'invalid_duration',
  'invalid_start_date',
  'invalid_division',
  'invalid_type',
  'invalid_visibility',
  'invalid_body',
  'invalid_code',
  'invalid_reference',
  'invalid_time',
  'invalid_avatar',
  'invalid_language',
  'invalid_theme',
  'invalid_palette',
  'invalid_input',
  'invalid_request',
  'forbidden',
  'not_found',
  'not_member',
  'not_owner',
  'not_group',
  'not_joinable',
  'not_public',
  'already_member',
  'khatma_closed',
  'owner_cannot_leave',
  'cannot_leave',
  'cannot_remove_owner',
  'part_taken',
  'part_completed',
  'rate_limited',
  'network',
  'email_not_confirmed',
  'google_not_configured',
  'google_cancelled',
  'google_state',
  'google_email_unverified',
  'google_failed',
  'guest_unavailable',
  'unknown',
]);
