/**
 * Converts SubRip (.srt) subtitle text into WebVTT (.vtt) format usable by HTML5 <track>.
 */
export function srtToVtt(srtText: string): string {
  const normalized = srtText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (normalized.startsWith('WEBVTT')) return normalized;

  const converted = normalized
    .replace(/^\uFEFF/, '')
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2 --> $3.$4');

  return `WEBVTT\n\n${converted}\n`;
}

export async function fileToVttObjectUrl(file: File): Promise<{ url: string; label: string }> {
  const text = await file.text();
  const vtt = file.name.toLowerCase().endsWith('.vtt') ? text : srtToVtt(text);
  const blob = new Blob([vtt], { type: 'text/vtt;charset=utf-8' });
  return {
    url: URL.createObjectURL(blob),
    label: file.name.replace(/\.(srt|vtt)$/i, '')
  };
}
