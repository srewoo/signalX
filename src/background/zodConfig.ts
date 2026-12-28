import { z } from 'zod';

/**
 * Zod compiles object validators with `new Function` unless told not to, and
 * the extension's content security policy blocks that. Import this module
 * before any module that builds a schema.
 */
z.config({ jitless: true });
