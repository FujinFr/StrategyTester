// Better Auth settings derived from the env. Docs: https://www.better-auth.com/docs/reference/options
import type { BetterAuthOptions } from 'better-auth';
import type { SendMail } from '../../../integrations/smtp/send-mail';
import { AUTH_BASE_PATH, CLIENT_IP_HEADER, MIN_PASSWORD_LENGTH } from '../auth.constants';
import { existingAccountMail, resetPasswordMail, verificationMail } from './auth-mails';

const APPLE_ORIGIN = 'https://appleid.apple.com'; // Apple posts its answer from its own origin
const ONE_HOUR_SECONDS = 3600;

interface IOAuthCredentials {
  clientId: string;
  clientSecret: string;
}

export interface IAuthSettings {
  publicUrl: string;
  secret: string;
  google?: IOAuthCredentials;
  apple?: IOAuthCredentials;
}

export function buildAuthOptions(
  { publicUrl, secret, google, apple }: IAuthSettings,
  sendMail: SendMail | undefined,
  eraseUserData: (userId: string) => Promise<void>,
) {
  return {
    appName: 'StrategyTester',
    baseURL: publicUrl,
    basePath: AUTH_BASE_PATH,
    secret,
    trustedOrigins: [publicUrl, ...(apple === undefined ? [] : [APPLE_ORIGIN])],
    socialProviders: { ...(google && { google }), ...(apple && { apple }) },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      requireEmailVerification: sendMail !== undefined,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: ONE_HOUR_SECONDS,
      ...(sendMail && {
        sendResetPassword: ({ user, url }) => sendMail(resetPasswordMail(user.email, url)),
        // the answer does not tell that the address is taken: its owner learns it from this message
        onExistingUserSignUp: ({ user }) => sendMail(existingAccountMail(user.email, publicUrl)),
      }),
    },
    ...(sendMail && {
      emailVerification: {
        sendOnSignUp: true,
        sendOnSignIn: true, // a link lost or expired: signing in again sends another one
        autoSignInAfterVerification: true,
        sendVerificationEmail: ({ user, url }) => sendMail(verificationMail(user.email, url)),
      },
    }),
    // before, not after: if the erasure fails, the account is still there and the user can try again
    user: { deleteUser: { enabled: true, beforeDelete: (user) => eraseUserData(user.id) } },
    // on in development too: a limit nobody runs locally is a limit nobody has tried
    rateLimit: { enabled: process.env.NODE_ENV !== 'test' },
    advanced: {
      // said explicitly: Better Auth turns this check off by itself under NODE_ENV=test
      disableOriginCheck: false,
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
      useSecureCookies: publicUrl.startsWith('https://'),
    },
    telemetry: { enabled: false },
  } satisfies BetterAuthOptions;
}
