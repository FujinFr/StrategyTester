import type { IncomingHttpHeaders } from 'node:http';
import type { Request, RequestHandler } from 'express';

export interface ISessionUser {
  /** ObjectId of the user, as hex text. */
  id: string;
  email: string;
  name: string;
}

/** What the rest of the service sees of Better Auth. */
export interface IAuthRuntime {
  /** Answers every request under AUTH_BASE_PATH. */
  handler: RequestHandler;
  /** The signed-in user of a request, null without a valid session. */
  findUser(headers: IncomingHttpHeaders): Promise<ISessionUser | null>;
  close(): Promise<void>;
}

/** A request that went through SessionGuard. */
export interface IAuthenticatedRequest extends Request {
  user: ISessionUser;
}

export interface ISignInMethods {
  google: boolean;
  apple: boolean;
  /** Address verification and password reset by e-mail. */
  email: boolean;
}
