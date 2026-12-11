// Every error leaves as RFC 9457 problem details (same shape as the backtester API, minus `engineCode`):
//   HttpException (validation, 404, guards…) → its own status, ValidationPipe's constraint list as detail
//   body-parser (too large, bad JSON)        → its own 4xx
//   anything else                            → 500 with a fixed message: never leak an internal one
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { HttpArgumentsHost } from '@nestjs/common/interfaces';
import { STATUS_CODES } from 'node:http';
import type { Request, Response } from 'express';
import type { IProblemDetails } from '../interfaces/problem-details.interface';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http: HttpArgumentsHost = host.switchToHttp();
    const request: Request = http.getRequest<Request>();
    const { status, detail } = classify(exception);
    if (status >= 500) {
      this.logger.error(detail, exception instanceof Error ? exception.stack : undefined);
    }
    const body: IProblemDetails = {
      type: 'about:blank',
      title: STATUS_CODES[status] ?? 'Error',
      status,
      detail,
      instance: request.url,
    };
    http.getResponse<Response>().status(status).type('application/problem+json').json(body);
  }
}

function classify(exception: unknown): { status: number; detail: string } {
  if (exception instanceof HttpException) {
    return { status: exception.getStatus(), detail: httpDetail(exception) };
  }
  if (isBodyParserError(exception)) {
    return { status: exception.status, detail: exception.message };
  }
  return { status: HttpStatus.INTERNAL_SERVER_ERROR, detail: 'Internal error' };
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
    const message = (response as { message: unknown }).message;
    return Array.isArray(message) ? message.join(', ') : String(message);
  }
  return exception.message;
}
