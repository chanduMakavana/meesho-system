import React, { useEffect } from 'react';
import { HelpCircle, Keyboard, Layers, Printer, QrCode, X } from 'lucide-react';

export function HelpModal({ onClose }) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-modal-title"
    >
      <div className="bg-surface rounded-2xl shadow-xl border border-line w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-sage" />
            <h2 id="help-modal-title" className="text-base font-bold text-ink">
              Quick Guide &amp; Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-ink-subtle hover:text-ink hover:bg-surface-alt cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
          <div className="p-3.5 rounded-xl bg-surface-alt/55 border border-line space-y-1.5">
            <div className="font-bold text-ink flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-sage" />
              1. Multi-Store Daily Workflow
            </div>
            <p className="text-ink-muted leading-relaxed">
              Ek saath apne sabhi Meesho accounts ke <strong>Label PDFs</strong> aur{' '}
              <strong>Picklist/Manifest PDFs</strong> drop karein. Agar 04/05 Dec SLA split chahiye
              to Meesho Ready-to-Ship table copy karke <strong>Sync SLA</strong> ya Chrome Extension
              use karein.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-surface-alt/55 border border-line space-y-1.5">
            <div className="font-bold text-ink flex items-center gap-1.5">
              <Keyboard className="w-4 h-4 text-sage" />
              2. Photo &amp; Keyboard Shortcuts
            </div>
            <ul className="text-ink-muted space-y-1">
              <li>• Kisi bhi product thumbnail par click karke <kbd className="px-1 bg-surface border border-line rounded">Ctrl+V</kbd> se screenshot paste karein.</li>
              <li>• Modal band karne ke liye <kbd className="px-1 bg-surface border border-line rounded">Esc</kbd> dabayein.</li>
              <li>• Products tab mein <strong>Backup JSON</strong> download karke kabhi bhi restore kar sakte hain.</li>
            </ul>
          </div>

          <div className="p-3.5 rounded-xl bg-surface-alt/55 border border-line space-y-1.5">
            <div className="font-bold text-ink flex items-center gap-1.5">
              <Printer className="w-4 h-4 text-sage" />
              3. Thermal 4×6 &amp; A4 Printing
            </div>
            <p className="text-ink-muted leading-relaxed">
              <strong>Print Labels</strong> mein <em>Thermal 4×6 + Photo</em> ya <em>A4 4/Page</em>{' '}
              chunein. Label agar thoda upar-neeche kate to <strong>Options → Crop Adjust (-25 to +35 pt)</strong>{' '}
              adjust karein aur <strong>Exclude Already Packed</strong> on karein.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-surface-alt/55 border border-line space-y-1.5">
            <div className="font-bold text-ink flex items-center gap-1.5">
              <QrCode className="w-4 h-4 text-sage" />
              4. Barcode / Phone Camera Scan
            </div>
            <p className="text-ink-muted leading-relaxed">
              <strong>Scan &amp; Pack</strong> mein USB scanner se seedha scan karein ya Chrome/Edge par{' '}
              <strong>Camera Scan</strong> dabayein. Same packet mein 2+ items hon to neeche poori items
              list aur multi-qty warning dikhti hai.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
