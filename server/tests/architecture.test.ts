import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

function collectTsFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

function getLayer(filePath: string): string | null {
  const normalized = filePath.replace(/\\/g, '/');
  for (const layer of ['ui', 'service', 'data', 'infra']) {
    if (normalized.includes(`/src/${layer}/`)) {
      return layer;
    }
  }
  return null;
}

const DISALLOWED_LAYER_IMPORTS: Record<string, string[]> = {
  ui: ['data', 'api'],
  service: ['ui', 'api'],
  data: ['ui', 'service'],
  infra: ['ui', 'service', 'data'],
};

describe('Layered Architecture Dependency Rules', () => {
  it('enforces strict top-down dependencies (ui -> service -> data; infra cross-cutting)', () => {
    const serverSrc = path.resolve(process.cwd(), 'src');
    const clientSrc = path.resolve(process.cwd(), '../client/src');
    const allFiles = [...collectTsFiles(serverSrc), ...collectTsFiles(clientSrc)];

    const violations: string[] = [];

    for (const file of allFiles) {
      const sourceLayer = getLayer(file);
      if (!sourceLayer) continue;

      const disallowed = DISALLOWED_LAYER_IMPORTS[sourceLayer] ?? [];
      const content = fs.readFileSync(file, 'utf8');
      const matches = content.matchAll(/from\s+['"]([^'"]+)['"]/g);

      for (const m of matches) {
        const imp = m[1];
        for (const forbidden of disallowed) {
          if (
            imp.startsWith(`@${forbidden}/`) ||
            (imp.startsWith('.') &&
              path
                .resolve(path.dirname(file), imp)
                .replace(/\\/g, '/')
                .includes(`/src/${forbidden}/`))
          ) {
            violations.push(
              `${file} (${sourceLayer}) imports forbidden layer ${forbidden}: ${imp}`,
            );
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
