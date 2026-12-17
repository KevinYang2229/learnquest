import { readFile } from 'node:fs/promises';

/**
 * Test-only loader for content/fixtures. Fixtures are unreviewed and must never be imported by
 * browser apps (enforced by dependency-cruiser `no-private-fixtures-in-browser`).
 */
const fixturesDir = new URL('../../content/fixtures/', import.meta.url);

export async function readFixture(fileName: string): Promise<unknown> {
  if (!/^[a-z0-9-]+(\.scoring)?\.json$/.test(fileName)) {
    throw new Error(`Invalid fixture name: ${fileName}`);
  }
  const text = await readFile(new URL(fileName, fixturesDir), 'utf8');
  return JSON.parse(text) as unknown;
}
