// Keep the provider's exact ID for pricing and for the upstream-ID display mode.
export const shortId = (value) =>
  String(value || '')
    .replace(/^openai\//i, '')
    .replace(/-\d{4}-\d\d-\d\d$/, '');
