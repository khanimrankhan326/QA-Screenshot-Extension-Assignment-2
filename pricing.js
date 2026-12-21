// USD per 1 million tokens, standard paid tier. Source: https://ai.google.dev/pricing
// (checked December 2026). Output price includes thinking tokens. Prices change:
// re-check before trusting cost numbers, and edit them here.
export const PRICING_USD_PER_1M = {
  'gemini-3.5-flash-lite': {input: 0.30, output: 2.50},
  'gemini-3.5-flash': {input: 1.50, output: 9.00}
};

/** Estimated cost in USD for one call, or null if the model or token counts are unknown. */
export function estimateCostUsd(model, inputTokens, outputTokens) {
  const price = PRICING_USD_PER_1M[model];
  if (!price || !Number.isFinite(inputTokens) || !Number.isFinite(outputTokens)) return null;
  return (inputTokens * price.input + outputTokens * price.output) / 1e6;
}
