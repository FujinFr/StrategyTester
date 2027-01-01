// Whose backtests are kept. The app fills it (src/app/BacktestSpace.tsx): this feature does not know who is signed in.
import { createContext, type Context } from 'react';

/** Id of the signed-in user, null when not known: nothing is then kept. */
export const HistoryOwnerContext: Context<string | null> = createContext<string | null>(null);
