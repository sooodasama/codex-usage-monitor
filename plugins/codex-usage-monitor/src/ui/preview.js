// Project the actual active conversation into the draft layout. The preview
// only needs the latest rows and must not overwrite the runtime settings.
function buildStructurePreviewTelemetry(base, overrides) {
  const live = telemetryStore.getState().telemetry || {};
  const active = live.activeConversation || {};
  return {
    ...live,
    settings: { ...live.settings, ...base, ...overrides },
    activeConversation: {
      ...active,
      recentSteps: (active.aggregated?.recentSteps || active.recentSteps || []).slice(0, 6),
    },
  };
}
