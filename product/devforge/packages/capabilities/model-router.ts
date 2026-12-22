import { z } from 'zod';

const modality = z.enum(['text', 'image', 'audio', 'video', 'file']);
const profile = z.object({
  id: z.string().min(1).max(120), provider: z.string().min(1).max(120),
  available: z.boolean(), runsLocally: z.boolean(), supportsTools: z.boolean(),
  inputModalities: z.array(modality).min(1).max(5),
  contextWindowTokens: z.number().int().positive().max(100_000_000),
  // Optional because a supplied profile may not have a known comparable price.
  inputPriceUsdPerMillion: z.number().finite().nonnegative().optional(),
  priority: z.number().int().min(0).max(1_000_000).optional()
}).strict();

/** All facts here are supplied by the caller, not measured or checked by DevForge. */
export const modelRouteSchema = z.object({
  profiles: z.array(profile).max(100),
  requirements: z.object({
    inputModalities: z.array(modality).min(1).max(5),
    minContextTokens: z.number().int().min(0).max(100_000_000),
    localOnly: z.boolean(), requireTools: z.boolean(),
    allowedProviders: z.array(z.string().min(1).max(120)).max(100).optional(),
    maxInputPriceUsdPerMillion: z.number().finite().nonnegative().optional()
  }).strict(),
  preference: z.enum(['priority', 'lowest_input_price', 'largest_context'])
}).strict();

export type ModelRouteResult =
  | { status: 'selected'; provider: string; model: string; preference: 'priority' | 'lowest_input_price' | 'largest_context'; eligible: number; explanation: string[] }
  | { status: 'no_eligible'; considered: number; reason: string }
  | { status: 'invalid_request'; reason: string };

/** Filter and order caller-supplied profiles; no network, model invocation or measurement. */
export function routeModel(input: unknown): ModelRouteResult {
  const parsed = modelRouteSchema.safeParse(input);
  if (!parsed.success) return { status: 'invalid_request', reason: 'Model routing request does not match the contract.' };
  const { profiles, requirements: r, preference } = parsed.data;
  const identifiers = new Set<string>();
  for (const p of profiles) {
    const key = JSON.stringify([p.provider, p.id]);
    if (identifiers.has(key)) return { status: 'invalid_request', reason: 'Model profiles must have unique provider and model identifiers.' };
    identifiers.add(key);
  }
  const eligible = profiles.filter(p => p.available && (!r.localOnly || p.runsLocally) && (!r.requireTools || p.supportsTools)
    && p.contextWindowTokens >= r.minContextTokens && r.inputModalities.every(m => p.inputModalities.includes(m))
    && (r.allowedProviders === undefined || r.allowedProviders.includes(p.provider))
    && (r.maxInputPriceUsdPerMillion === undefined || (p.inputPriceUsdPerMillion !== undefined && p.inputPriceUsdPerMillion <= r.maxInputPriceUsdPerMillion))
    && (preference !== 'lowest_input_price' || p.inputPriceUsdPerMillion !== undefined));
  if (!eligible.length) return { status: 'no_eligible', considered: profiles.length, reason: 'No supplied profile meets all requirements and the chosen ranking needs.' };
  eligible.sort((a, b) => {
    const rank = preference === 'lowest_input_price' ? a.inputPriceUsdPerMillion! - b.inputPriceUsdPerMillion!
      : preference === 'largest_context' ? b.contextWindowTokens - a.contextWindowTokens
      : (a.priority ?? 1_000_001) - (b.priority ?? 1_000_001);
    return rank || (a.provider < b.provider ? -1 : a.provider > b.provider ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
  const selected = eligible[0];
  return { status: 'selected', provider: selected.provider, model: selected.id, preference, eligible: eligible.length,
    explanation: [
      'Selected from caller-supplied, available profiles meeting all stated requirements.',
      preference === 'priority' ? `Caller priority: ${selected.priority ?? 'not specified'}.`
        : preference === 'largest_context' ? `Supplied context window: ${selected.contextWindowTokens} tokens.`
        : `Supplied USD input price per million tokens: ${selected.inputPriceUsdPerMillion}.`,
      'Availability, privacy, prices and quality were not independently verified.'
    ] };
}
