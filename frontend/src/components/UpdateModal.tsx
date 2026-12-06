import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import type { UpdateCheckResult } from '../types';
import {
  checkAppUpdate,
  downloadAppUpdate,
  installAppUpdate,
} from '../services/api';

interface UpdateModalProps {
  initialStatus: UpdateCheckResult | null;
  onStatusChange: (next: UpdateCheckResult) => void;
  onClose: () => void;
}

export function UpdateModal({
  initialStatus,
  onStatusChange,
  onClose,
}: UpdateModalProps) {
  const [status, setStatus] = useState<UpdateCheckResult | null>(initialStatus);
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [phaseMessage, setPhaseMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runCheck = async () => {
    setChecking(true);
    setErrorMsg(null);
    try {
      const res = await checkAppUpdate();
      setStatus(res);
      onStatusChange(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to check for updates right now.'
      );
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (!status) {
      void runCheck();
    }
  }, []);

  const handleDownloadAndInstall = async () => {
    if (!status?.release) return;
    setInstalling(true);
    setErrorMsg(null);
    try {
      setPhaseMessage('Downloading latest installer...');
      const downloaded = await downloadAppUpdate({
        downloadUrl: status.release.downloadUrl,
        installerFilename: status.release.installerFilename,
        sha256: status.release.sha256,
      });

      setPhaseMessage('Starting Windows setup to install the update...');
      await installAppUpdate(downloaded.filePath);
      setPhaseMessage(
        'Windows installer opened. Follow the setup prompt to finish upgrading.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not install update right now.'
      );
      setPhaseMessage(null);
    } finally {
      setInstalling(false);
    }
  };

  const sizeMb =
    status?.release?.fileSizeBytes && status.release.fileSizeBytes > 0
      ? `${(status.release.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB`
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="update-dialog-title" className="text-base font-bold text-gray-900">
              Print &amp; Pickup — Software Update
            </h2>
            <p className="mt-0.5 text-xs text-gray-500">
              Installed version: v{status?.currentVersion || '0.1.0'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {checking && (
            <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 p-3.5 text-xs text-gray-600">
              <RefreshCw className="h-4 w-4 animate-spin text-teal-700" />
              <span>Checking for newer versions...</span>
            </div>
          )}

          {!checking && status?.offlineNotice && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              {status.offlineNotice}
            </div>
          )}

          {!checking && status && !status.offlineNotice && !status.updateAvailable && (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <div>
                <p className="font-semibold">You are on the latest version (v{status.latestVersion})</p>
                <p className="mt-0.5 text-emerald-800">
                  No new update is waiting right now.
                </p>
              </div>
            </div>
          )}

          {!checking && status?.updateAvailable && status.release && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-700 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                  <Sparkles className="h-3 w-3" />
                  New Version v{status.release.version}
                </span>
                {sizeMb && (
                  <span className="text-[11px] font-medium text-teal-900">{sizeMb}</span>
                )}
              </div>

              <h3 className="mt-2.5 text-sm font-bold text-gray-900">
                {status.release.title}
              </h3>
              {status.release.summary && (
                <p className="mt-1 text-xs leading-relaxed text-gray-700">
                  {status.release.summary}
                </p>
              )}

              {status.release.highlights.length > 0 && (
                <ul className="mt-2.5 space-y-1 text-xs text-gray-700">
                  {status.release.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-1.5">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-700" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {phaseMessage && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs font-medium text-blue-900">
              {phaseMessage}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void runCheck()}
            disabled={checking || installing}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            Check Again
          </button>

          {status?.updateAvailable && status.release && (
            <button
              type="button"
              onClick={() => void handleDownloadAndInstall()}
              disabled={installing}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {installing ? 'Preparing Update...' : 'Download & Install'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
