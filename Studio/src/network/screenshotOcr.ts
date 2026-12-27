import { recognizeScreenshot, type ScreenshotDraft } from "./screenshotTopology";
import type { Worker } from "tesseract.js";
import { embeddedDrawioXml, readDrawioScreenshot } from "./drawioScreenshot";

export async function readScreenshot(file: File, onProgress: (percent: number) => void, signal?: AbortSignal): Promise<{ draft: ScreenshotDraft; previewUrl: string }> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024) throw new Error('PNG / JPEG / WebP ≤ 12 MB');
  signal?.throwIfAborted();
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    if (bitmap.width * bitmap.height > 32_000_000) throw new Error('Image ≤ 32 megapixels');
    // Technical drawings often use small labels. Preserve their original
    // resolution up to a bounded pixel budget, including on mobile.
    const scale = Math.min(1, 3400 / Math.max(bitmap.width, bitmap.height), Math.sqrt(8_000_000 / (bitmap.width * bitmap.height)));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Canvas unavailable');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  } finally { bitmap.close(); }
  signal?.throwIfAborted();
  onProgress(5);
  if(file.type==="image/png"){
    const xml=embeddedDrawioXml(await file.arrayBuffer());
    signal?.throwIfAborted();
    if(xml){
      const draft=readDrawioScreenshot(xml,canvas.width,canvas.height);
      if(draft){onProgress(100);return {draft,previewUrl:URL.createObjectURL(file)};}
    }
  }
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  const base = new URL('ocr/', new URL(import.meta.env.BASE_URL, document.baseURI));
  let worker: Worker | undefined;
  let stopped = false;
  let rejectStop: (reason: unknown) => void = () => {};
  const stop = new Promise<never>((_, reject) => { rejectStop = reject; });
  const abort = () => { stopped = true; rejectStop(new DOMException('Aborted', 'AbortError')); };
  signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(() => { stopped = true; rejectStop(new Error('OCR timeout')); }, 120_000);
  try {
    if (signal?.aborted) abort();
    const initialization = createWorker(['eng', 'fra'], OEM.LSTM_ONLY, {
      workerPath: new URL('worker.min.js', base).href,
      corePath: new URL('tesseract-core-lstm.wasm.js', base).href,
      langPath: base.href.replace(/\/$/, ''),
      workerBlobURL: false,
      logger: ({ status, progress }) => { if (!stopped) onProgress(status === 'recognizing text' ? 45 + 50 * progress : 10 + 30 * progress); },
      errorHandler: reason => { stopped = true; rejectStop(new Error(String(reason))); },
    }).then(async initialized => {
      if (stopped) await initialized.terminate();
      else worker = initialized;
      return initialized;
    });
    const active = await Promise.race([initialization, stop]);
    await Promise.race([active.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT }), stop]);
    const { data } = await Promise.race([active.recognize(canvas, {}, { blocks: true }), stop]);
    const lines = (data.blocks ?? []).flatMap(block => block.paragraphs.flatMap(paragraph => paragraph.lines.flatMap(line => [
      { text: line.text.trim(), confidence: line.confidence, ...line.bbox },
      ...(line.words.length > 1 ? line.words.map(word => ({ text: word.text, confidence: word.confidence, ...word.bbox })) : []),
    ])));
    const draft = recognizeScreenshot(lines, pixels);
    onProgress(100);
    return { draft, previewUrl: URL.createObjectURL(file) };
  } finally {
    stopped = true;
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
    await worker?.terminate();
  }
}
