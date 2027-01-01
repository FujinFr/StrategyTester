// NotFoundPage — an address that leads nowhere.
import { Link } from 'react-router-dom';
import { PageHeader } from '@/common/components';

export function NotFoundPage() {
  return <PageHeader title="Page not found" subtitle="Nothing lives at this address." actions={<Link to="/">Go to the home page</Link>} />;
}
