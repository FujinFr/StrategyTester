// MemecoinSpace — layout route of the memecoin pages: hands them the user's X contacts, so that they flag the tokens naming one.
import { useMemo } from 'react';
import { Outlet } from 'react-router-dom';
import { useXContacts } from '@/features/account/hooks/useXContacts';
import { XContactsContext } from '@/features/memecoin/context/x-contacts';

export function MemecoinSpace() {
  const { data, isError } = useXContacts();
  const handles: ReadonlySet<string> = useMemo(() => new Set(data?.items.map(({ handle }) => handle)), [data]);
  return (
    <XContactsContext.Provider value={handles}>
      {/* without the list, "no flag" would be read as "not a contact" */}
      {isError && data === undefined && <p className="st-label" role="status" style={{ marginBottom: 12 }}>Your X contacts could not be loaded: no token is flagged for now.</p>}
      <Outlet />
    </XContactsContext.Provider>
  );
}
