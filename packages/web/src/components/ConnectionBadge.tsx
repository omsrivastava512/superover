import type { ConnectionStatus, LoadStatus } from '../types';

export interface ConnectionBadgeProps {
  readonly connectionStatus: ConnectionStatus;
  readonly loadStatus: LoadStatus;
  readonly lastConfirmedScore?: string | undefined;
}

function getConnectionLabel(
  connectionStatus: ConnectionStatus,
  loadStatus: LoadStatus,
  lastConfirmedScore?: string | undefined,
): string {
  switch (connectionStatus) {
    case 'connected':
      return 'Connected';
    case 'reconnecting':
      return lastConfirmedScore !== undefined
        ? `Reconnecting · Last confirmed ${lastConfirmedScore}`
        : 'Reconnecting';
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
  lastConfirmedScore,
}: ConnectionBadgeProps) {
  const label = getConnectionLabel(connectionStatus, loadStatus, lastConfirmedScore);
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
