const channelName = "pharmadev:workspace-changes";

export function openWorkspaceChannel() {
  return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(channelName);
}

export function publishWorkspaceChange() {
  const channel = openWorkspaceChannel();
  channel?.postMessage("workspace-changed");
  channel?.close();
}
