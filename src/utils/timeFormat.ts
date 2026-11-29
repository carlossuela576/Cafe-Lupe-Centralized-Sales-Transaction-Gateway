/**
 * Philippine Time (Asia/Manila) & Timer End Formatting Helpers (Revision 004)
 */

export function formatTimerEndManila(endsAtIso?: string | null): string {
  if (!endsAtIso) return 'Ends — PHT';
  const ms = new Date(endsAtIso).getTime();
  if (Number.isNaN(ms)) return 'Ends — PHT';

  try {
    const formatted = new Intl.DateTimeFormat('en-PH', {
      timeZone: 'Asia/Manila',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(ms));
    return `Ends ${formatted} PHT`;
  } catch {
    return `Ends ${new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} PHT`;
  }
}

export function formatDateTimeManila(iso?: string | null): string {
  if (!iso) return '—';
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return '—';
  try {
    return (
      new Intl.DateTimeFormat('en-PH', {
        timeZone: 'Asia/Manila',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }).format(new Date(ms)) + ' PHT'
    );
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export function formatCountdownClock(secondsRemaining: number): string {
  const safe = Math.max(0, Math.floor(secondsRemaining));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getManilaTodayDateString(): string {
  try {
    // en-CA formats YYYY-MM-DD cleanly
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Manila',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().split('T')[0];
  }
}
