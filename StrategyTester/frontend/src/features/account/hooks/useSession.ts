// The session and what changes it.
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  changeName, deleteAccount, fetchHasPassword, fetchSession, fetchSignInMethods, signIn, signOut, signUp, startSocialSignIn,
} from '../api/account.api';
import type { Credentials, SocialProvider } from '../types';
import { goTo } from '../utils/go-to';

export const SESSION_KEY = ['account', 'session'] as const;

/** `data`: the user, null when signed out, undefined when not known (loading, or the service is down). */
export function useSession() {
  return useQuery({ queryKey: SESSION_KEY, queryFn: fetchSession, staleTime: 60_000 });
}

export function useSignInMethods() {
  return useQuery({ queryKey: ['account', 'sign-in-methods'], queryFn: fetchSignInMethods, staleTime: Infinity });
}

export function useHasPassword() {
  return useQuery({ queryKey: ['account', 'has-password'], queryFn: fetchHasPassword, staleTime: 60_000 });
}

export function useSignIn() {
  const openSession = useOpenSession();
  return useMutation({ mutationFn: signIn, onSuccess: openSession });
}

export function useSignUp(returnTo: string) {
  const openSession = useOpenSession();
  return useMutation({ mutationFn: (credentials: Credentials) => signUp(credentials, returnTo), onSuccess: openSession });
}

export function useSocialSignIn(returnTo: string) {
  return useMutation({
    mutationFn: (provider: SocialProvider) => startSocialSignIn(provider, returnTo),
    onSuccess: (address) => goTo(address),
  });
}

export function useChangeName() {
  const refreshSession = useRefreshSession();
  return useMutation({ mutationFn: changeName, onSuccess: refreshSession });
}

/** The page is reloaded: nothing of this user stays in memory for the next one. */
export function useSignOut() {
  return useMutation({ mutationFn: signOut, onSuccess: () => goTo('/') });
}

export function useDeleteAccount() {
  return useMutation({ mutationFn: deleteAccount, onSuccess: () => goTo('/') });
}

/** After an expired session the page was not reloaded: what the former user had read must not be shown to the next one. */
function useOpenSession(): () => Promise<void> {
  const queryClient: QueryClient = useQueryClient();
  const refreshSession = useRefreshSession();
  return () => {
    queryClient.removeQueries({ type: 'inactive' });
    return refreshSession();
  };
}

/** The mutation stays pending until the new session is read. */
function useRefreshSession(): () => Promise<void> {
  const queryClient: QueryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: SESSION_KEY });
}
