// The cursor contract shared by every paginated memecoin list (tokens, positions, snapshots):
// the first page has no cursor, each next one asks for the previous page's `nextCursor`, null ends the list.
// Spread into `useInfiniteQuery({ ...CURSOR_PAGING, queryKey, queryFn })`.

export const CURSOR_PAGING = {
  initialPageParam: undefined as string | undefined,
  getNextPageParam: (lastPage: { nextCursor: string | null }): string | undefined => lastPage.nextCursor ?? undefined,
};
