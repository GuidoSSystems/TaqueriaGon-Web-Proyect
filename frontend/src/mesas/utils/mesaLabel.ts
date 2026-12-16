const SPECIAL_MESA_NAMES: Record<number, string> = {
  14: 'A',
  15: 'B',
};

export function formatMesaLabel(numeroMesa?: number | null, fallbackId?: number | null): string {
  const num = numeroMesa ?? fallbackId ?? 0;
  const special = SPECIAL_MESA_NAMES[num];
  if (special) {
    return `Mesa ${special}`;
  }
  return `Mesa ${String(num).padStart(2, '0')}`;
}
