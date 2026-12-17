// Which top-bar entry a memecoin page belongs to. `NavLink` alone cannot say it: "Memecoins" is a
// prefix of "Paper" (/memecoin/portfolio), and a position page (/memecoin/positions/:id) is under
// "Paper" without sharing its path.
export type MemecoinSection = 'tokens' | 'paper';

const PAPER_PREFIXES = ['/memecoin/portfolio', '/memecoin/positions'];

// The section of `pathname`, or null outside /memecoin.
export function memecoinSection(pathname: string): MemecoinSection | null {
  if (!isUnder(pathname, '/memecoin')) return null;
  return PAPER_PREFIXES.some((prefix) => isUnder(pathname, prefix)) ? 'paper' : 'tokens';
}

// `/memecoin` or `/memecoin/...`, never `/memecoins`.
function isUnder(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}
