import {
  Body,
  Controller,
  Get,
  Inject,
  Post,
  Req,
  Res,
  HttpException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { CommunityService } from './service';
import { cookieToken, requireOrigin } from './security';
export const COMMUNITY_SERVICE = Symbol('COMMUNITY_SERVICE');
@Controller('api/community')
export class CommunityController {
  constructor(
    @Inject(COMMUNITY_SERVICE)
    private readonly service: CommunityService,
  ) {}
  private async identity(req: Request) {
    requireOrigin(req.get('origin'));
    const csrf = req.get('x-csrf-token');
    if (!csrf) throw new HttpException('Request token required', 403);
    return await this.service.identity(cookieToken(req.get('cookie')), csrf);
  }
  private cookie(res: Response, token: string, maxAge = 7 * 86400000) {
    res.cookie('cc_account', token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge,
    });
  }
  @Get('session')
  async session(
    @Req()
    req: Request,
    @Res({ passthrough: true })
    res: Response,
  ) {
    res.setHeader('Cache-Control', 'no-store');
    return await this.service.session(cookieToken(req.get('cookie')));
  }
  private async authenticate(
    body: unknown,
    req: Request,
    res: Response,
    register: boolean,
  ) {
    requireOrigin(req.get('origin'));
    const result = await this.service.authenticate(
      body,
      req.socket.remoteAddress ?? 'unknown',
      register,
    );
    await this.service.logout(cookieToken(req.get('cookie')));
    this.cookie(res, result.token);
    res.setHeader('Cache-Control', 'no-store');
    return { user: result.user, csrf: result.csrf };
  }
  @Post('register')
  async register(
    @Body()
    body: unknown,
    @Req()
    req: Request,
    @Res({ passthrough: true })
    res: Response,
  ) {
    return await this.authenticate(body, req, res, true);
  }
  @Post('socket-ticket')
  async socketTicket(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const id = await this.identity(req);
    res.setHeader('Cache-Control', 'no-store');
    return await this.service.socketTicket(id.hash, req.get('origin') ?? '');
  }
  @Post('login')
  async login(
    @Body()
    body: unknown,
    @Req()
    req: Request,
    @Res({ passthrough: true })
    res: Response,
  ) {
    return await this.authenticate(body, req, res, false);
  }
  @Post('logout')
  async logout(
    @Req()
    req: Request,
    @Res({ passthrough: true })
    res: Response,
  ) {
    const id = await this.identity(req);
    await this.service.logout(id.token);
    this.cookie(res, '', 0);
    return { ok: true };
  }
  @Get('lobby')
  async lobby(
    @Req()
    req: Request,
    @Res({ passthrough: true })
    res: Response,
  ) {
    res.setHeader('Cache-Control', 'no-store');
    return await this.service.lobby(
      (await this.service.identity(cookieToken(req.get('cookie')))).user.id,
    );
  }
  @Post('friends/request')
  async request(
    @Req()
    req: Request,
    @Body()
    body: unknown,
  ) {
    await this.service.requestFriend((await this.identity(req)).user.id, body);
    return { ok: true };
  }
  @Post('friends/action')
  async friend(
    @Req()
    req: Request,
    @Body()
    body: unknown,
  ) {
    await this.service.friendAction((await this.identity(req)).user.id, body);
    return { ok: true };
  }
  @Post('invitations')
  async invite(
    @Req()
    req: Request,
    @Body()
    body: unknown,
  ) {
    await this.service.invite((await this.identity(req)).user.id, body);
    return { ok: true };
  }
  @Post('invitations/action')
  async answer(
    @Req()
    req: Request,
    @Body()
    body: unknown,
  ) {
    const game = await this.service.invitationAction(
      (await this.identity(req)).user.id,
      body,
    );
    return { ok: true, game };
  }
  @Post('games/rematch')
  async rematch(
    @Req()
    req: Request,
    @Body()
    body: unknown,
  ) {
    return {
      ok: true,
      game: await this.service.rematch(
        (await this.identity(req)).user.id,
        body,
      ),
    };
  }
}
