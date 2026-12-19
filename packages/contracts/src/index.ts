/**
 * Public entry of @learnquest/contracts.
 * Must not depend on React, Phaser, DB clients or other internal packages.
 */
export const CONTENT_SCHEMA_VERSION = 1 as const;
export type ContentSchemaVersion = typeof CONTENT_SCHEMA_VERSION;

export * from './content';
export * from './events';
export * from './api';
