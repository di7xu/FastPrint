import PdfWorker from '../workers/pdf.worker?worker';

interface PendingCall {
  resolve: (value: any) => void;
  reject: (err: Error) => void;
  timer: number;
}

class PdfEngineClient {
  private worker: Worker | null = null;
  private seq = 1;
  private pending = new Map<number, PendingCall>();

  private getWorker(): Worker {
    if (!this.worker) {
      const worker = new PdfWorker();
      worker.onmessage = (event: MessageEvent) => {
        const { id, success, payload, error } = event.data;
        const entry = this.pending.get(id);
        if (!entry) return;
        window.clearTimeout(entry.timer);
        this.pending.delete(id);
        if (success) {
          entry.resolve(payload);
        } else {
          entry.reject(new Error(error || 'Could not read PDF file'));
        }
      };
      worker.onerror = (err) => {
        for (const entry of this.pending.values()) {
          window.clearTimeout(entry.timer);
          entry.reject(new Error(err.message || 'PDF worker failed'));
        }
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
      };
      this.worker = worker;
    }
    return this.worker;
  }

  private call<T>(
    type: string,
    payload: unknown,
    transfer?: Transferable[],
    timeoutMs = 15000
  ): Promise<T> {
    const id = this.seq++;
    const worker = this.getWorker();
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('PDF took too long to open. Please try another file.'));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      if (transfer && transfer.length > 0) {
        worker.postMessage({ id, type, payload }, transfer);
      } else {
        worker.postMessage({ id, type, payload });
      }
    });
  }

  async loadPdf(fileBytes: ArrayBuffer): Promise<{ pageCount: number; isEncrypted: boolean }> {
    const copy = fileBytes.slice(0);
    const res = await this.call<{ pageCount: number; isEncrypted: boolean }>(
      'LOAD_PDF',
      { buffer: copy },
      [copy],
      12000
    );
    return {
      pageCount: res.isEncrypted ? 0 : Math.max(1, res.pageCount),
      isEncrypted: Boolean(res.isEncrypted),
    };
  }

  async exportEditedPdf(
    originalBytes: ArrayBuffer,
    keptPages: number[],
    rotations: Record<number, number>
  ): Promise<{ bytes: Uint8Array; pageCount: number }> {
    const copy = originalBytes.slice(0);
    const res = await this.call<{ pdfBuffer: ArrayBuffer; pageCount: number }>(
      'EXPORT_EDITED_PDF',
      { buffer: copy, keptPages, rotations },
      [copy],
      25000
    );
    return {
      bytes: new Uint8Array(res.pdfBuffer),
      pageCount: res.pageCount,
    };
  }
}

export const pdfEngine = new PdfEngineClient();
