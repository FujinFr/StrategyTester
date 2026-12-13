// What the files of a given folder name export, grouped by domain (the first folder under `root`).
// ONE COPY PER APP, like openapi-descriptions.ts (the other copy: memecoin/api/test/utils/exports-by-domain.ts).
//
// The search is recursive: a `dto/` at any depth counts. A folder that does not exist yields nothing, but any
// other filesystem error (permissions, a broken link…) propagates: a guard that silently sees no file would
// pass for the wrong reason.
import { readdirSync, type Dirent } from 'node:fs';
import path from 'node:path';
import type { Type } from '@nestjs/common';

export type ExportsByDomain = Map<string, Array<[string, unknown]>>;

export function exportsByDomain(root: string, folder: string): ExportsByDomain {
  const byDomain: ExportsByDomain = new Map();
  for (const entry of readDirectory(root)) {
    if (entry.isFile() && entry.name.endsWith('.ts') && path.basename(entry.parentPath) === folder) {
      const domain: string = path.relative(root, entry.parentPath).split(path.sep)[0] ?? '';
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const exported: Array<[string, unknown]> = Object.entries(require(path.join(entry.parentPath, entry.name)) as Record<string, unknown>);
      byDomain.set(domain, [...(byDomain.get(domain) ?? []), ...exported]);
    }
  }
  return byDomain;
}

/** The classes among the exports (a DTO file may also export a constant or a helper function). */
export function classesOf(exported: Array<[string, unknown]>): Type<unknown>[] {
  return exported
    .map(([, value]) => value)
    .filter((value): value is Type<unknown> => typeof value === 'function' && /^class\b/.test(Function.prototype.toString.call(value)));
}

function readDirectory(dir: string): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true, recursive: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}
