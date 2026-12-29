import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../config/env';
import type { ISignInMethods } from '../interfaces/auth.interface';

@Injectable()
export class AuthService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  /** What this installation can do, so that the front never shows a button that fails. */
  signInMethods(): ISignInMethods {
    return {
      google: this.config.get('GOOGLE_CLIENT_ID', { infer: true }) !== undefined,
      apple: this.config.get('APPLE_CLIENT_ID', { infer: true }) !== undefined,
      email: this.config.get('SMTP_URL', { infer: true }) !== undefined,
    };
  }
}
