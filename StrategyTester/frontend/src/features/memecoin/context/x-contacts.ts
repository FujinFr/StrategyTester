// The X accounts the signed-in user knows. The app fills it (src/app/MemecoinSpace.tsx): this feature does not know where they are kept.
import { createContext, useContext, type Context } from 'react';

/** Handles in lower case, without @. */
export const XContactsContext: Context<ReadonlySet<string>> = createContext<ReadonlySet<string>>(new Set());

/** True when the X account a token names is one of the user's contacts. */
export function useIsXContact(handle: string | null | undefined): boolean {
  const contacts: ReadonlySet<string> = useContext(XContactsContext);
  return handle != null && contacts.has(handle);
}
