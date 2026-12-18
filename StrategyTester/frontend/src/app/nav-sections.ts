// Which top-bar entry a memecoin page belongs to. `NavLink` alone cannot say it: "Memecoins" is a
// prefix of "Paper" (/memecoin/portfolio), and the position and performance pages are under "Paper"
// without sharing its path.
export type MemecoinSection = 'tokens' | 'paper';

const PAPER_PREFIXES = ['/memecoin/portfolio', '/memecoin/positions', '/memecoin/performance'];

// The section of `pathname`, or null outside /memecoin.
// Case-insensitive, like React Router's own matching (/Memecoin/Portfolio renders the portfolio).
export function memecoinSection(pathname: string): MemecoinSection | null {
  const path: string = pathname.toLowerCase();
  if (!isUnder(path, '/memecoin')) return null;
  return PAPER_PREFIXES.some((prefix) => isUnder(path, prefix)) ? 'paper' : 'tokens';
}

// `/memecoin` or `/memecoin/...`, never `/memecoins`.
function isUnder(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}
