import {
  ArcPanelError,
  ArcPanelTaskError,
  ArcPanelTimeoutError,
  ArcPanelConnectionError,
  type ErrorCode,
} from '@arcpanel/sdk';
export class UsageError extends Error {
  readonly code = 'E_USAGE';
}
export const exitCodes: Record<ErrorCode, number> = {
  E_UNAUTHENTICATED: 3,
  E_API_DISABLED: 3,
  E_FORBIDDEN: 4,
  E_NOTEXIST: 5,
  E_GONE: 5,
  E_VALIDATION: 6,
  E_INVALID: 6,
  E_ARGS: 6,
  E_EXISTS: 6,
  E_INUSE: 6,
  E_LIMIT: 6,
  E_SUSPENDED: 6,
  E_UNSUSPENDED: 6,
  E_PASSWORD: 6,
  E_DISABLED: 6,
  E_METHOD_NOT_ALLOWED: 6,
  E_RATE_LIMIT: 7,
  E_SERVER: 8,
  E_PARSING: 8,
  E_DISK: 8,
  E_LA: 8,
  E_CONNECT: 8,
  E_FTP: 8,
  E_DB: 8,
  E_RRD: 8,
  E_UPDATE: 8,
  E_RESTART: 8,
};
export function exitCode(error: unknown, waiting = false): number {
  if (error instanceof UsageError) return 2;
  if (error instanceof ArcPanelError) return exitCodes[error.code] ?? 8;
  if (error instanceof ArcPanelTaskError) return 9;
  if (error instanceof ArcPanelTimeoutError) return waiting ? 9 : 8;
  if (error instanceof ArcPanelConnectionError) return 8;
  if (error instanceof Error && error.name === 'AbortError') return 130;
  return 1;
}
export function renderError(
  error: unknown,
  json: boolean,
  requestId?: string,
): string {
  const body: Record<string, unknown> =
    error instanceof ArcPanelError
      ? error.toJSON()
      : {
          code:
            error instanceof UsageError
              ? 'E_USAGE'
              : error instanceof ArcPanelTaskError
                ? 'E_TASK'
                : error instanceof ArcPanelTimeoutError
                  ? 'E_TIMEOUT'
                  : error instanceof ArcPanelConnectionError
                    ? 'E_CONNECT'
                    : 'E_INTERNAL',
          message:
            error instanceof Error ? error.message : 'Unexpected CLI error',
        };
  delete body.name;
  if (!body.requestId && requestId) body.requestId = requestId;
  if (error instanceof ArcPanelTaskError) body.task = error.task;
  if (error instanceof ArcPanelConnectionError)
    body.message += '; run arc configure or pass --ca-bundle for TLS trust';
  if (json) return JSON.stringify(body) + '\n';
  let text = `${body.code}: ${body.message}${body.requestId ? ` (request ${body.requestId})` : ''}\n`;
  if (body.fields) text += JSON.stringify(body.fields) + '\n';
  if (body.commands)
    text += `Refused commands: ${JSON.stringify(body.commands)}\n`;
  if (error instanceof ArcPanelTaskError)
    text += `${JSON.stringify(error.task.error)}\n${error.task.log.split('\n').slice(-10).join('\n')}\n`;
  return text;
}
