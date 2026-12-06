import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

export class PdfPasswordError extends Error {
  public readonly code: 'NEED_PASSWORD' | 'INCORRECT_PASSWORD';

  constructor(code: 'NEED_PASSWORD' | 'INCORRECT_PASSWORD', message: string) {
    super(message);
    this.name = 'PdfPasswordError';
    this.code = code;
  }
}

/**
 * Opens an encrypted PDF with the supplied password on the user's device and
 * rebuilds a clean, unencrypted print-ready PDF so the shop printer can print
 * it without asking for the customer's password.
 */
export async function unlockPdfToPrintableFile(params: {
  bytes: ArrayBuffer;
  fileName: string;
  password: string;
  onProgress?: (current: number, total: number) => void;
}): Promise<{ file: File; bytes: ArrayBuffer; pageCount: number }> {
  const { bytes, fileName, password, onProgress } = params;
  const dataCopy = new Uint8Array(bytes.slice(0));

  const loadingTask = pdfjsLib.getDocument({
    data: dataCopy,
    password,
  });

  let pdfDoc: Awaited<typeof loadingTask.promise>;
  try {
    pdfDoc = await loadingTask.promise;
  } catch (err: unknown) {
    const e = err as { name?: string; code?: number; message?: string };
    if (
      e?.name === 'PasswordException' ||
      e?.code === pdfjsLib.PasswordResponses.NEED_PASSWORD ||
      e?.code === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD
    ) {
      const isWrong = e?.code === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD;
      throw new PdfPasswordError(
        isWrong ? 'INCORRECT_PASSWORD' : 'NEED_PASSWORD',
        isWrong
          ? 'Incorrect password. Please check and try again.'
          : 'This PDF requires a password to open.'
      );
    }
    throw new Error(e?.message || 'Unable to unlock this PDF.');
  }

  try {
    const total = pdfDoc.numPages;
    const outPdf = await PDFDocument.create();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas unavailable to unlock PDF.');
    }

    for (let i = 1; i <= total; i++) {
      onProgress?.(i, total);
      const page = await pdfDoc.getPage(i);
      const baseViewport = page.getViewport({ scale: 1 });
      // Keep crisp ~180 DPI print clarity without blowing up memory on long documents
      const scale = total > 25 ? 1.5 : 2.0;
      const viewport = page.getViewport({ scale });

      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      page.cleanup();

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.9)
      );
      if (!blob) {
        throw new Error(`Failed to process page ${i}`);
      }
      const jpgBytes = new Uint8Array(await blob.arrayBuffer());
      const embedded = await outPdf.embedJpg(jpgBytes);
      const outPage = outPdf.addPage([baseViewport.width, baseViewport.height]);
      outPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: baseViewport.width,
        height: baseViewport.height,
      });
    }

    const unlockedBytes = await outPdf.save({ useObjectStreams: false });
    const outCopy = new Uint8Array(unlockedBytes.length);
    outCopy.set(unlockedBytes);
    const outFile = new File([outCopy], fileName, { type: 'application/pdf' });
    return {
      file: outFile,
      bytes: outCopy.buffer,
      pageCount: total,
    };
  } finally {
    await pdfDoc.cleanup();
    void loadingTask.destroy();
  }
}
