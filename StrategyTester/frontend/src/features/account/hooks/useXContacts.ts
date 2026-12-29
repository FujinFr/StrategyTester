// The user's list of X contacts and what changes it.
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { addXContact, deleteAllXContacts, deleteXContact, fetchXContacts, importXContacts } from '../api/account.api';

const X_CONTACTS_KEY = ['account', 'x-contacts'] as const;

export function useXContacts() {
  return useQuery({ queryKey: X_CONTACTS_KEY, queryFn: fetchXContacts, staleTime: 60_000 });
}

export const useAddXContact = () => useXContactsChange(addXContact);
export const useImportXContacts = () => useXContactsChange(importXContacts);
export const useDeleteXContact = () => useXContactsChange(deleteXContact);
export const useDeleteAllXContacts = () => useXContactsChange(deleteAllXContacts);

/** Whatever the outcome, the list is read again: a refused change often means that it was out of date. */
function useXContactsChange<Input, Output>(change: (input: Input) => Promise<Output>) {
  const queryClient: QueryClient = useQueryClient();
  return useMutation({ mutationFn: change, onSettled: () => queryClient.invalidateQueries({ queryKey: X_CONTACTS_KEY }) });
}
