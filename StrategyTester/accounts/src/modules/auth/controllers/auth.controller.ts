// Our own routes around the session. Sign-up, sign-in, password, OAuth: Better Auth, under /auth/* (app.setup.ts).
import { Controller, Get, Header, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { CurrentUser } from '../decorators/current-user.decorator';
import { SessionUserDto, SignInMethodsDto } from '../dto/auth-response.dto';
import { SessionGuard } from '../guards/session.guard';
import type { ISessionUser } from '../interfaces/auth.interface';
import { AuthService } from '../services/auth.service';

@ApiTags('Auth')
@Controller()
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /** Not throttled: the other services ask it for every request of every user, from one IP each. */
  @ApiOperation({ summary: 'The signed-in user; asked by the other services with the cookie of the request they received' })
  @ApiCookieAuth()
  @ApiOkResponse({ type: SessionUserDto })
  @ApiUnauthorizedResponse({ description: 'No valid session' })
  @SkipThrottle()
  @Header('Cache-Control', 'no-store')
  @UseGuards(SessionGuard)
  @Get('session')
  session(@CurrentUser() user: ISessionUser): SessionUserDto {
    return user;
  }

  @ApiOperation({ summary: 'Which ways to sign in are configured on this installation' })
  @ApiOkResponse({ type: SignInMethodsDto })
  @Get('sign-in-methods')
  signInMethods(): SignInMethodsDto {
    return this.authService.signInMethods();
  }
}
