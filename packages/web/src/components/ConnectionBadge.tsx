import type { ConnectionStatus, LoadStatus } from '../types';

export interface ConnectionBadgeProps {
  readonly connectionStatus: ConnectionStatus;
  readonly loadStatus: LoadStatus;
}

function getConnectionLabel(
  connectionStatus: ConnectionStatus,
  loadStatus: LoadStatus,
): string {
  switch (connectionStatus) {
    case 'connected':
      return 'Connected';
    case 'reconnecting':
      return 'Reconnecting';
    case 'connecting':
      return 'Connecting';
    case 'disconnected':
      return loadStatus === 'loading' ? 'Connecting' : 'Disconnected';
  }
}

function getBadgeModifier(
  connectionStatus: ConnectionStatus,
  loadStatus: LoadStatus,
): string {
  switch (connectionStatus) {
    case 'connected':
      return 'connection-badge--connected';
    case 'reconnecting':
      return 'connection-badge--reconnecting';
    case 'connecting':
      return 'connection-badge--connecting';
    case 'disconnected':
      return loadStatus === 'loading'
        ? 'connection-badge--connecting'
        : 'connection-badge--disconnected';
  }
}

export function ConnectionBadge({
  connectionStatus,
  loadStatus,
}: ConnectionBadgeProps) {
  const label = getConnectionLabel(connectionStatus, loadStatus);
  const modifier = getBadgeModifier(connectionStatus, loadStatus);

  return (
    <span
      className={`connection-badge ${modifier}`}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-status={connectionStatus}
    >
      <span className="connection-badge__dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
