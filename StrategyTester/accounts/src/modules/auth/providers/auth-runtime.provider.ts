// Builds Better Auth. The library is ESM only and this service is CommonJS, hence the dynamic imports;
// nothing else in the code base imports it at run time.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Logger, type FactoryProvider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, RequestHandler } from 'express';
import { mongo } from 'mongoose';
import type { Env } from '../../../config/env';
import { SERVER_SELECTION_TIMEOUT_MS } from '../../../database/mongoose.config';
import { createMailSender, type SendMail } from '../../../integrations/smtp/send-mail';
import { ContactsRepository } from '../../contacts/repositories/contacts.repository';
import { AUTH_RUNTIME, CLIENT_IP_HEADER } from '../auth.constants';
import type { IAuthRuntime } from '../interfaces/auth.interface';
import { buildAuthOptions, type IAuthSettings } from '../utils/auth-options';
import { limitMails } from '../utils/limit-mails';

export const authRuntimeProvider: FactoryProvider<Promise<IAuthRuntime>> = {
  provide: AUTH_RUNTIME,
  inject: [ConfigService, ContactsRepository],
  useFactory: createAuthRuntime,
};

async function createAuthRuntime(config: ConfigService<Env, true>, contactsRepository: ContactsRepository): Promise<IAuthRuntime> {
  const { betterAuth } = await import('better-auth');
  const { mongodbAdapter } = await import('better-auth/adapters/mongodb');
  const { fromNodeHeaders, toNodeHandler } = await import('better-auth/node');

  // its own client: Mongoose hands over its one only after a first successful connection, and a database
  // that is down must not prevent the start (see mongoose.config.ts). This one connects at the first query.
  const client = new mongo.MongoClient(config.get('MONGODB_URI', { infer: true }), { serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS });
  const auth = betterAuth({
    ...buildAuthOptions(readSettings(config), mailSenderOf(config), (userId) => contactsRepository.removeAll(userId)),
    // no `client` option: it turns transactions on, and they need a replica set
    database: mongodbAdapter(client.db()),
  });

  return {
    handler: withClientIp(toNodeHandler(auth)),
    async findUser(headers) {
      // read only: a renewal here would reach the database and not the cookie, which would then end 7 days after
      // the sign-in whatever the user does. `/auth/get-session`, asked by the front, renews both.
      const session = await auth.api.getSession({ headers: fromNodeHeaders(headers), query: { disableRefresh: true } });
      return session === null ? null : { id: session.user.id, email: session.user.email, name: session.user.name };
    },
    close: () => client.close(true),
  };
}

function readSettings(config: ConfigService<Env, true>): IAuthSettings {
  return {
    publicUrl: config.get('PUBLIC_URL', { infer: true }),
    secret: config.get('AUTH_SECRET', { infer: true }),
    google: credentials(config.get('GOOGLE_CLIENT_ID', { infer: true }), config.get('GOOGLE_CLIENT_SECRET', { infer: true })),
    apple: credentials(config.get('APPLE_CLIENT_ID', { infer: true }), config.get('APPLE_CLIENT_SECRET', { infer: true })),
  };
}

function credentials(clientId: string | undefined, clientSecret: string | undefined): IAuthSettings['google'] {
  return clientId === undefined || clientSecret === undefined ? undefined : { clientId, clientSecret };
}

function mailSenderOf(config: ConfigService<Env, true>): SendMail | undefined {
  const url: string | undefined = config.get('SMTP_URL', { infer: true });
  const from: string | undefined = config.get('MAIL_FROM', { infer: true });
  if (url === undefined || from === undefined) return undefined;
  const logger = new Logger('Mail');
  return inBackground(limitMails(createMailSender(url, from), () => logger.warn('mail dropped: too many of this kind to one address')), logger);
}

/** The answer never waits for the mail: its delay would tell which addresses have an account. */
function inBackground(send: SendMail, logger: Logger): SendMail {
  return async (mail) => {
    // the SMTP code only: the message of the error can hold the address
    send(mail).catch((error: unknown) => logger.error(`mail not sent (${(error as { code?: string }).code ?? 'unknown'})`));
  };
}

/** Better Auth limits by IP and only reads it from a header: write that header ourselves, from Express's `req.ip`. */
function withClientIp(handle: (request: IncomingMessage, response: ServerResponse) => Promise<void>): RequestHandler {
  return (request: Request, response, next) => {
    request.headers[CLIENT_IP_HEADER] = request.ip ?? '';
    handle(request, response).catch(next);
  };
}
