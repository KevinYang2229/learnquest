import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTENT_SCHEMA_VERSION } from './index';

const schemaUrl = new URL('../../../contracts/level.schema.json', import.meta.url);

describe('@learnquest/contracts public entry', () => {
  it('matches the schemaVersion const in contracts/level.schema.json', () => {
    const schema: unknown = JSON.parse(readFileSync(schemaUrl, 'utf8'));
    expect(schema).toMatchObject({ properties: { schemaVersion: { const: CONTENT_SCHEMA_VERSION } } });
  });
});
