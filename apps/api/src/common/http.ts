import { type ArgumentsHost, BadRequestException, Catch, type ExceptionFilter, HttpException, Logger, type PipeTransform } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { CLIENT_IP_HEADER } from '../auth.js';

export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    throw new BadRequestException({
      message: 'Some details need attention.',
      issues: result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  }
}

/** Express resolves the address using its trusted-proxy setting; a value sent by the client is discarded. */
export function requestContext(request: Request, response: Response, next: NextFunction) {
  const id = randomUUID();
  request.headers['x-request-id'] = id;
  request.headers[CLIENT_IP_HEADER] = request.ip ?? '0.0.0.0';
  response.setHeader('X-Request-Id', id);
  next();
}

/** Blocks cross-site writes that would otherwise carry the session cookie. */
export function requireTrustedOrigin(webUrl: string) {
  const allowed = new URL(webUrl).origin;
  return (request: Request, response: Response, next: NextFunction) => {
    const safe = ['GET', 'HEAD', 'OPTIONS'].includes(request.method);
    if (safe || !request.headers.cookie || request.headers.origin === allowed) return next();
    response.status(403).json({ message: 'Request origin is not allowed.' });
  };
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Http');

  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    if (response.headersSent) return response.end();
    const requestId = request.headers['x-request-id'];
    if (error instanceof HttpException) {
      const body = error.getResponse();
      return response.status(error.getStatus()).json({ ...(typeof body === 'string' ? { message: body } : body), requestId });
    }
    const status = (error as { status?: unknown } | null)?.status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return response.status(status).json({ message: 'The request could not be read.', requestId });
    }
    this.logger.error(`${request.method} ${request.path} failed [${requestId}]`, error instanceof Error ? error.stack : undefined);
    return response.status(500).json({ message: 'Something went wrong on our side. Please try again.', requestId });
  }
}
