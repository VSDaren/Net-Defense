export function formatNetNumber(value: number): string {
  if (!Number.isFinite(value)) { return '0'; }
  const rounded = Math.round(value);
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);

  if (abs < 1000) {
    return `${sign}${abs}`;
  }
  if (abs < 10000) {
    const thousands = Math.floor(abs / 1000);
    const rem = String(abs % 1000).padStart(3, '0');
    return `${sign}${thousands},${rem}`;
  }
  if (abs < 1_000_000) {
    const tenths = Math.floor(abs / 100);
    const whole = Math.floor(tenths / 10);
    const dec = tenths % 10;
    return dec === 0 ? `${sign}${whole}k` : `${sign}${whole},${dec}k`;
  }
  const hundredths = Math.floor(abs / 10000);
  const whole = Math.floor(hundredths / 100);
  const dec = hundredths % 100;
  if (dec === 0) { return `${sign}${whole}M`; }
  const decStr = String(dec).padStart(2, '0').replace(/0$/, '');
  return `${sign}${whole},${decStr}M`;
}
