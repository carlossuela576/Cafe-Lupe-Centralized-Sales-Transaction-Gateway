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

export function getManilaTodayDateString(baseDate: Date = new Date()): string {
  try {
    // en-CA formats YYYY-MM-DD cleanly
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Manila',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(baseDate);
  } catch {
    return baseDate.toISOString().split('T')[0];
  }
}

export function getManilaNowTimeString(baseDate: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Manila',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(baseDate);
    const hour = parts.find((p) => p.type === 'hour')?.value || '00';
    const minute = parts.find((p) => p.type === 'minute')?.value || '00';
    return `${hour === '24' ? '00' : hour}:${minute}`;
  } catch {
    return `${String(baseDate.getHours()).padStart(2, '0')}:${String(baseDate.getMinutes()).padStart(2, '0')}`;
  }
}

export function getManilaDateKeyFromIso(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return getManilaTodayDateString(d);
}

export function getManilaTimeHHmmFromIso(iso?: string | null): string {
  if (!iso) return '09:00';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '09:00';
  return getManilaNowTimeString(d);
}

export function manilaDateTimeToIso(dateStr: string, timeStr: string = '09:00'): string {
  const cleanDate = (dateStr || getManilaTodayDateString()).trim();
  const cleanTime = (timeStr || '09:00').trim().slice(0, 5);
  const candidate = new Date(`${cleanDate}T${cleanTime}:00+08:00`);
  if (!Number.isNaN(candidate.getTime())) {
    return candidate.toISOString();
  }
  return new Date().toISOString();
}
