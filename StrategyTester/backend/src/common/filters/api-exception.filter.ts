// ≈ ApiExceptionHandler.java: every error leaves as RFC 9457 problem details with `engineCode`.
//   engine codes 1, 5             → 400
//   engine codes 2, 3, 4, unknown → 500
//   validation / bad argument / candles that do not exist → 400, engineCode -1
//   no market data source / no AI → 503, engineCode -1
//   AI produced no valid rule     → 422, engineCode -1
//   body-parser (too large, bad JSON) → its 4xx, engineCode -1
//   rate limit (throttler)        → 429, engineCode -1, standard Retry-After header
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { HttpArgumentsHost } from '@nestjs/common/interfaces';
import { STATUS_CODES } from 'node:http';
import type { Request, Response } from 'express';
import { EngineCode } from '../../engine/interfaces/engine.interface';
import { EngineError, InvalidCandleLayoutError } from '../../engine/errors/engine.errors';
import { MarketDataRequestError, MarketDataUnavailableError } from '../../market-data/errors/market-data.errors';
import { AiUnavailableError, RuleGenerationError } from '../../strategy/errors/strategy.errors';
import { IProblemDetails, NOT_FROM_ENGINE } from '../interfaces/problem-details.interface';

// `status` is a plain number: comparing it to the enum member directly trips no-unsafe-enum-comparison
const TOO_MANY_REQUESTS: number = HttpStatus.TOO_MANY_REQUESTS;

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http: HttpArgumentsHost = host.switchToHttp();
    const request: Request = http.getRequest<Request>();
    const { status, detail, engineCode } = classify(exception);
    if (status >= 500) {
      this.logger.error(detail, exception instanceof Error ? exception.stack : undefined);
    }
    const body: IProblemDetails = {
      type: 'about:blank',
      title: STATUS_CODES[status] ?? 'Error',
      status,
      detail,
      instance: request.url,
      engineCode,
    };
    const response: Response = http.getResponse<Response>();
    if (status === TOO_MANY_REQUESTS) {
      setStandardRetryAfter(response);
    }
    response.status(status).type('application/problem+json').json(body);
  }
}

/** A named throttler writes `Retry-After-<name>`; clients only read the standard `Retry-After` (seconds). */
function setStandardRetryAfter(response: Response): void {
  const waits: number[] = response.getHeaderNames()
    .filter((name) => name.startsWith('retry-after'))
    .map((name) => Number(response.getHeader(name)))
    .filter(Number.isFinite);
  if (waits.length > 0) {
    response.setHeader('Retry-After', String(Math.max(...waits)));
  }
}

function classify(exception: unknown): { status: number; detail: string; engineCode: number } {
  if (exception instanceof EngineError) {
    const status = isCallerFault(exception.code) ? HttpStatus.BAD_REQUEST : HttpStatus.INTERNAL_SERVER_ERROR;
    return { status, detail: exception.message, engineCode: exception.code };
  }
  if (exception instanceof MarketDataUnavailableError || exception instanceof AiUnavailableError) {
    return { status: HttpStatus.SERVICE_UNAVAILABLE, detail: exception.message, engineCode: NOT_FROM_ENGINE };
  }
  if (exception instanceof RuleGenerationError) {
    return { status: HttpStatus.UNPROCESSABLE_ENTITY, detail: exception.message, engineCode: NOT_FROM_ENGINE };
  }
  if (exception instanceof InvalidCandleLayoutError || exception instanceof MarketDataRequestError) {
    return { status: HttpStatus.BAD_REQUEST, detail: exception.message, engineCode: NOT_FROM_ENGINE };
  }
  if (exception instanceof HttpException) {
    return { status: exception.getStatus(), detail: httpDetail(exception), engineCode: NOT_FROM_ENGINE };
  }
  if (isBodyParserError(exception)) {
    return { status: exception.status, detail: exception.message, engineCode: NOT_FROM_ENGINE };
  }
  return { status: HttpStatus.INTERNAL_SERVER_ERROR, detail: 'Internal error', engineCode: NOT_FROM_ENGINE };
}

/** Codes the caller can fix (bad input value, invalid rule) → 400; the rest is ours → 500. */
function isCallerFault(code: number): boolean {
  return code === EngineCode.USER_VALUE_INCORRECT || code === EngineCode.INVALID_RULE;
}

/** Express body-parser raises http-errors (413 too large, 400 malformed JSON): exposable 4xx, not ours. */
function isBodyParserError(exception: unknown): exception is { status: number; message: string } {
  if (typeof exception !== 'object' || exception === null) {
    return false;
  }
  // `type` ('entity.too.large', 'entity.parse.failed'…) narrows it to body-parser: another error
  // with `expose` must not get its raw message into the response
  const { status, expose, type } = exception as { status?: unknown; expose?: unknown; type?: unknown };
  return expose === true && typeof type === 'string' && typeof status === 'number' && status >= 400 && status < 500;
}

/** ValidationPipe puts the list of failed constraints in `message`. */
function httpDetail(exception: HttpException): string {
  const response: string | object = exception.getResponse();
  if (typeof response === 'object' && response !== null && 'message' in response) {
    const message = response.message;
    return Array.isArray(message) ? message.join(', ') : String(message);
  }
  return exception.message;
}
