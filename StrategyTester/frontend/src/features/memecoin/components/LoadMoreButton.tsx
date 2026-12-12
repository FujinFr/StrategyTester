// LoadMoreButton — "Charger plus" of a cursor-paginated list.
// Accessibility: `aria-busy` while the next page loads; the button is disabled then (no double request); a polite live
// region announces the end once the user has loaded the last page, and receives the focus the button leaves behind
// (a focused element that disappears sends the focus to <body>). Key it by the identity of the list (filter, mint):
// a new list must not inherit the "end reached" of the previous one.
import { Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/common/components';

export interface LoadMoreButtonProps {
  label: string;
  /** The next page is being fetched. */
  loading: boolean;
  /** There is a next page. On the last page the button goes away and `endMessage` is announced. */
  hasMore: boolean;
  /** Announced, and focused, when the user has just loaded the last page (e.g. "Début de l'historique atteint."). */
  endMessage: string;
  onClick: () => void;
}

export function LoadMoreButton({ label, loading, hasMore, endMessage, onClick }: LoadMoreButtonProps) {
  const [requested, setRequested] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLParagraphElement>(null);
  // nothing is announced for a list that fits in one page: the end is news only after a "load more"
  const ended: boolean = requested && !hasMore && !loading;

  useEffect(() => {
    if (!ended) return;
    const active: Element | null = document.activeElement;
    // only when the focus was lost with the button; never steal it from a field the user went to
    if (active === null || active === document.body || wrapperRef.current?.contains(active)) endRef.current?.focus();
  }, [ended]);

  function handleClick() {
    setRequested(true);
    onClick();
  }

  return (
    <div ref={wrapperRef} aria-busy={loading}>
      {hasMore && <Button variant="ghost" disabled={loading} onClick={handleClick}>{loading ? 'Chargement…' : label}</Button>}
      {/* always mounted: a live region is only announced when its content changes after it exists */}
      <Typography ref={endRef} component="p" variant="caption" role="status" aria-live="polite" tabIndex={-1}>
        {ended ? endMessage : ''}
      </Typography>
    </div>
  );
}
