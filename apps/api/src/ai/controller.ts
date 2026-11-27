import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import {
  Body,
  Controller,
  Get,
  HttpException,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AiService } from './service';
export const AI_SERVICE = Symbol('AI_SERVICE');
@Controller('api/ai')
export class AiController {
  constructor(@Inject(AI_SERVICE) private readonly service: AiService) {}
  private session(
    request: Request,
    response: Response,
  ): { session: string; ip: string } {
    const secret = this.service.config.secret || 'disabled-development-only';
    const cookie = request.headers.cookie
      ?.split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('cc_session='))
      ?.slice(11);
    const sign = (value: string) =>
      createHmac('sha256', secret).update(value).digest('base64url');
    let token = cookie ?? '';
    const parts = token.split('.');
    const value = `${parts[0]}.${parts[1]}`;
    const supplied = Buffer.from(parts[2] ?? '');
    const expected = Buffer.from(sign(value));
    if (
      !/^[a-f0-9-]{36}$/.test(parts[0] ?? '') ||
      !Number.isFinite(Number(parts[1])) ||
      Number(parts[1]) < Date.now() ||
      Number(parts[1]) > Date.now() + 86400000 ||
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    ) {
      token = `${randomUUID()}.${Date.now() + 86400000}`;
      token += `.${sign(token)}`;
      response.cookie('cc_session', token, {
        httpOnly: true,
        sameSite: 'strict',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 86400000,
        path: '/api/ai',
      });
    }
    const hash = (value: string) =>
      createHash('sha256').update(`${secret}:${value}`).digest('hex');
    return {
      session: hash(token.split('.')[0]!),
      ip: hash(
        `${new Date().toISOString().slice(0, 10)}:${request.socket.remoteAddress ?? 'unknown'}`,
      ),
    };
  }
  @Get('status')
  status(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader('Cache-Control', 'no-store');
    return this.service.status(this.session(request, response).session);
  }
  @Post('explain-move')
  explain(
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const origins = (
      process.env.WEB_ORIGINS ?? 'http://localhost:3000,http://127.0.0.1:3000'
    ).split(',');
    if (!request.headers.origin || !origins.includes(request.headers.origin))
      throw new HttpException('Origin not allowed', 403);
    if (!request.is('application/json'))
      throw new HttpException('JSON required', 400);
    response.setHeader('Cache-Control', 'no-store');
    const identity = this.session(request, response);
    return this.service.explain(body, identity.session, identity.ip);
  }
}
