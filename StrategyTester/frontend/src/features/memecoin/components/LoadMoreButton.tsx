// LoadMoreButton — "Charger plus" of a cursor-paginated list: disabled while the next page loads (no double request).
// The caller renders it only while there is a next page.
import { Button } from '@/common/components';

export interface LoadMoreButtonProps {
  label: string;
  /** The next page is being fetched. */
  loading: boolean;
  onClick: () => void;
}

export function LoadMoreButton({ label, loading, onClick }: LoadMoreButtonProps) {
  return (
    <div>
      <Button variant="ghost" disabled={loading} onClick={onClick}>{loading ? 'Chargement…' : label}</Button>
    </div>
  );
}
