import { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { btnPrimaryCls, Modal } from './UiPrimitives';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
        Install app
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Install app
        </button>

        <Modal
          open={showIOSGuide}
          title="Install iBionic HR on iPhone / iPad"
          onClose={() => setShowIOSGuide(false)}
          maxWidth="max-w-sm"
        >
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            <p>
              1. Tap the <strong>Share</strong> button in the Safari toolbar.
            </p>
            <p>
              2. Scroll down and select <strong>Add to Home Screen</strong>.
            </p>
            <p>
              3. Tap <strong>Add</strong> to launch iBionic HR full-screen like an app.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className={`${btnPrimaryCls} w-full mt-2`}
            >
              Got it
            </button>
          </div>
        </Modal>
      </>
    );
  }

  return null;
}
