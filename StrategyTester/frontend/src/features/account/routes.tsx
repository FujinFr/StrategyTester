// Pages of the account. The sign-in ones are public; ACCOUNT_ROUTE goes behind the session guard of `app/`.
import type { RouteObject } from 'react-router-dom';
import { AccountPage } from './pages/AccountPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { SignInPage } from './pages/SignInPage';

export const signInRoutes: RouteObject[] = [
  // two keys: what was typed or refused on one page does not follow on the other
  { path: 'sign-in', element: <SignInPage key="sign-in" mode="sign-in" /> },
  { path: 'sign-up', element: <SignInPage key="sign-up" mode="sign-up" /> },
  { path: 'forgot-password', element: <ForgotPasswordPage /> },
  { path: 'reset-password', element: <ResetPasswordPage /> },
];

export const ACCOUNT_ROUTE: RouteObject = { path: 'account', element: <AccountPage /> };
