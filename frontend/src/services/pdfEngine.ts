import MuPdfWorker from '../workers/mupdf.worker?worker';

interface PendingCall {
  resolve: (value: any) => void;
  reject: (err: Error) => void;
}

class PdfEngineClient {
  private worker: Worker | null = null;
  private seq = 1;
  private pending = new Map<number, PendingCall>();

  private getWorker(): Worker {
    if (!this.worker) {
      const worker = new MuPdfWorker();
      worker.onmessage = (event: MessageEvent) => {
        const { id, success, payload, error } = event.data;
        const entry = this.pending.get(id);
        if (!entry) return;
        this.pending.delete(id);
        if (success) {
          entry.resolve(payload);
        } else {
          entry.reject(new Error(error || 'PDF engine error'));
        }
      };
      worker.onerror = (err) => {
        for (const entry of this.pending.values()) {
          entry.reject(new Error(err.message || 'PDF worker crashed'));
        }
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
      };
      this.worker = worker;
    }
    return this.worker;
  }

  private call<T>(type: string, payload: unknown, transfer?: Transferable[]): Promise<T> {
    const id = this.seq++;
    const worker = this.getWorker();
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      if (transfer && transfer.length > 0) {
        worker.postMessage({ id, type, payload }, transfer);
      } else {
        worker.postMessage({ id, type, payload });
      }
    });
  }

  async loadPdf(fileBytes: ArrayBuffer): Promise<number> {
    const copy = fileBytes.slice(0);
    const res = await this.call<{ pageCount: number }>(
      'LOAD_PDF',
      { buffer: copy },
      [copy]
    );
    return res.pageCount;
  }

  async renderThumbnailUrl(
    pageIndex: number,
    scale = 0,
    rotationDeg = 0
  ): Promise<string> {
    const res = await this.call<{ pageIndex: number; jpegBuffer: ArrayBuffer }>(
      'RENDER_PAGE',
      { pageIndex, scale, rotationDeg }
    );
    const blob = new Blob([res.jpegBuffer], { type: 'image/jpeg' });
    return URL.createObjectURL(blob);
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
      [copy]
    );
    return {
      bytes: new Uint8Array(res.pdfBuffer),
      pageCount: res.pageCount,
    };
  }
}

export const pdfEngine = new PdfEngineClient();
