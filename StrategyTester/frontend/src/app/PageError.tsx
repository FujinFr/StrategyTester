// PageError — takes the place of a page that could not be downloaded or that crashed; the top bar stays usable.
import { useEffect } from 'react';
import { useRouteError } from 'react-router-dom';
import { Button, PageHeader } from '@/common/components';

export function PageError() {
  const error: unknown = useRouteError();
  useEffect(() => { console.error(error); }, [error]);
  return (
    <PageHeader
      title="This page did not open"
      subtitle="The app may have been updated since you opened it, the connection may have been cut, or the page has a fault. Reload to try the latest version."
      actions={<Button onClick={() => window.location.reload()}>Reload</Button>}
    />
  );
}
