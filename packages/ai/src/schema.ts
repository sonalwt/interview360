import { z } from 'zod';
import type { JsonSchema } from './model.js';

const kept = new Set(['type', 'properties', 'required', 'items', 'enum', 'const', 'anyOf', 'description', 'additionalProperties']);
const limits: Record<string, string> = {
  minLength: 'at least % characters', maxLength: 'at most % characters', minItems: 'at least % items',
  maxItems: 'at most % items', minimum: 'minimum %', maximum: 'maximum %',
};

/**
 * Reduces a Zod schema to the JSON Schema subset every provider accepts. Limits become hints in the
 * description, and the full Zod schema still checks the reply. Optional fields are refused because some
 * providers require every property; use `.nullable()` instead.
 */
export function toModelSchema(schema: z.ZodType): JsonSchema {
  const visit = (node: Record<string, unknown>, path: string): JsonSchema => {
    if ('$ref' in node || 'oneOf' in node || 'allOf' in node) throw new Error(`Unsupported schema construct at ${path}`);
    const result: JsonSchema = {};
    for (const [key, value] of Object.entries(node)) {
      if (!kept.has(key)) continue;
      if (key === 'properties') {
        const entries = Object.entries(value as Record<string, Record<string, unknown>>);
        result[key] = Object.fromEntries(entries.map(([name, child]) => [name, visit(child, `${path}.${name}`)]));
      } else if (key === 'items') result[key] = visit(value as Record<string, unknown>, `${path}[]`);
      else if (key === 'anyOf') result[key] = (value as Record<string, unknown>[]).map((child) => visit(child, path));
      else result[key] = value;
    }
    const hints = Object.entries(limits)
      .filter(([key]) => typeof node[key] === 'number' && Math.abs(node[key]) < Number.MAX_SAFE_INTEGER)
      .map(([key, text]) => text.replace('%', String(node[key])));
    if (hints.length) result.description = [node.description, `(${hints.join(', ')})`].filter(Boolean).join(' ');
    if (node.type === 'object') {
      if (!node.properties) throw new Error(`Open-ended objects are not supported at ${path}`);
      const required = new Set((node.required as string[] | undefined) ?? []);
      const missing = Object.keys(node.properties).filter((name) => !required.has(name));
      if (missing.length) throw new Error(`Optional fields are not supported at ${path}: ${missing.join(', ')}`);
      result.additionalProperties = false;
    }
    return result;
  };
  return visit(z.toJSONSchema(schema) as Record<string, unknown>, '$');
}
