// LoadMoreButton — "Charger plus" of a cursor-paginated list.
// Accessibility: `aria-busy` while the next page loads; the button stays focusable then but is `aria-disabled` and
// ignores clicks (no double request, and a keyboard user keeps their place). A polite live region announces the end
// once the user's own "load more" has brought the last page, and receives the focus the button leaves behind (a focused
// element that disappears sends the focus to <body>). The announcement follows a click only: a background refetch that
// changes `hasMore` never repeats it. Key it by the identity of the list (filter, mint): a new list must not inherit
// the "end reached" of the previous one.
import { Typography } from '@mui/material';
import { type Dispatch, type RefObject, type SetStateAction, useEffect, useRef, useState } from 'react';
import { Button } from '@/common/components';

/** idle → (click) requested → (the page is fetching) loading → idle, or ended when it was the last page. */
type Phase = 'idle' | 'requested' | 'loading' | 'ended';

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
  const [phase, setPhase]: [Phase, Dispatch<SetStateAction<Phase>>] = useState<Phase>('idle');
  const next: Phase = nextPhase(phase, loading, hasMore);
  // state adjusted during render (React's pattern for state derived from a props change), never in an effect
  if (next !== phase) setPhase(next);
  const ended: boolean = next === 'ended';
  const wrapperRef: RefObject<HTMLDivElement | null> = useRef<HTMLDivElement>(null);
  const endRef: RefObject<HTMLParagraphElement | null> = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!ended) return;
    const active: Element | null = document.activeElement;
    // only when the focus was lost with the button; never steal it from a field the user went to
    if (active === null || active === document.body || wrapperRef.current?.contains(active)) endRef.current?.focus();
  }, [ended]);

  function handleClick() {
    setPhase('requested');
    onClick();
  }

  return (
    <div ref={wrapperRef} aria-busy={loading}>
      {hasMore && <Button variant="ghost" busy={loading} onClick={handleClick}>{loading ? 'Chargement…' : label}</Button>}
      {/* always mounted: a live region is only announced when its content changes after it exists */}
      <Typography ref={endRef} component="p" variant="caption" role="status" aria-live="polite" tabIndex={-1}>
        {ended ? endMessage : ''}
      </Typography>
    </div>
  );
}

/** The end is reached only through the user's own request; a page that appears again (refetch) closes it. */
function nextPhase(phase: Phase, loading: boolean, hasMore: boolean): Phase {
  switch (phase) {
    case 'requested':
      if (!hasMore) return 'ended';
      return loading ? 'loading' : 'requested';
    case 'loading':
      if (loading) return 'loading';
      return hasMore ? 'idle' : 'ended';
    case 'ended':
      return hasMore ? 'idle' : 'ended';
    case 'idle':
      return 'idle';
  }
}
