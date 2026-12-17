/**
 * Public entry of @learnopia/learning — pure learning-domain functions only
 * (no DOM, Phaser, HTTP, DB or Auth). Scoring/mastery land in T04.
 */
import { CONTENT_SCHEMA_VERSION, type ContentSchemaVersion } from '@learnopia/contracts';

export const SUPPORTED_SCHEMA_VERSION: ContentSchemaVersion = CONTENT_SCHEMA_VERSION;
