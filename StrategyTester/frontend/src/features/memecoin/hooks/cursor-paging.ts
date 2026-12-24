// The cursor contract shared by every paginated memecoin list (tokens, positions, snapshots):
// the first page has no cursor, each next one asks for the previous page's `nextCursor`, null ends the list.
// Spread into `useInfiniteQuery({ ...CURSOR_PAGING, queryKey, queryFn })`.
import { isNotFound } from '../utils/pages';
import { waitAtLeast } from '../utils/tokens';

export const CURSOR_PAGING = {
  initialPageParam: undefined as string | undefined,
  getNextPageParam: (lastPage: { nextCursor: string | null }): string | undefined => lastPage.nextCursor ?? undefined,
};

/** `refetchInterval` of a list that grows by itself: asked again while only its first page is loaded (past that, every page would be
 * asked again), never by an API without the route (404). */
export function refreshFirstPage(everyMs: number) {
  return ({ state }: { state: { error: unknown; data?: { pages: unknown[] } } }): number | false => {
    const isFrozen: boolean = isNotFound(state.error) || (state.data?.pages.length ?? 0) > 1;
    return isFrozen ? false : waitAtLeast(state.error, everyMs);
  };
}
