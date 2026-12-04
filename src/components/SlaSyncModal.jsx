import React, { useMemo, useRef, useState } from 'react';
import { CalendarClock, CheckCircle2, ClipboardPaste, Trash2, Upload, X } from 'lucide-react';
import { parseMeeshoSlaInput, summarizeSlaPreview } from '../lib/slaParser.js';

export function SlaSyncModal({
  workspaceOrders = [],
  onApplySla,
  onClose,
}) {
  const [rawText, setRawText] = useState('');
  const [pasteCount, setPasteCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const csvInputRef = useRef(null);

  const parsedEntries = useMemo(() => parseMeeshoSlaInput(rawText), [rawText]);
  const preview = useMemo(
    () => summarizeSlaPreview(parsedEntries, workspaceOrders),
    [parsedEntries, workspaceOrders],
  );

  const appendText = (txt) => {
    const clean = String(txt || '').trim();
    if (!clean) return;
    setRawText((prev) => (prev.trim() ? `${prev.trim()}\n\n${clean}` : clean));
    setPasteCount((c) => c + 1);
  };

  const handleFileUpload = async (file) => {
    if (!file) return;
    const text = await file.text();
    appendText(text);
  };

  const handlePasteFromClipboard = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt) appendText(txt);
    } catch {
      // Fallback: user pastes manually into textarea
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!parsedEntries.length) return;
    setSaving(true);
    try {
      await onApplySla(parsedEntries);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sla-modal-title"
    >
      <div className="bg-surface rounded-2xl shadow-xl border border-line w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-sage" />
            <h2 id="sla-modal-title" className="text-base font-bold text-ink">
              Sync Dispatch Date / SLA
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="bg-sage-soft/75 border border-sage-border rounded-xl p-3 text-xs text-sage-ink space-y-1">
            <p className="font-semibold">
              Single ya Multiple Pages dono ke liye:
            </p>
            <p>
              • <strong>Page 1</strong> par{' '}
              <kbd className="px-1 bg-surface border border-line rounded">Ctrl+A</kbd> →{' '}
              <kbd className="px-1 bg-surface border border-line rounded">Ctrl+C</kbd> karke{' '}
              <strong>Paste Clipboard</strong> dabayein.
              <br />
              • Agar <strong>Page 2, Page 3</strong> bhi hain, to agle page se copy karke{' '}
              <strong>+ Append Next Page</strong> dabate jayein — sab pages merge ho jayenge!
              <br />
              • Ya Meesho par <strong>Dispatch Date = Today</strong> filter lagakar sirf 1 page
              copy karein, ya <strong>CSV file</strong> upload karein.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePasteFromClipboard}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sage text-surface hover:bg-sage-hover text-xs font-semibold cursor-pointer transition-colors"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              {rawText.trim() ? '+ Append Next Page' : 'Paste Clipboard'}
            </button>

            <button
              type="button"
              onClick={() => csvInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line-strong bg-surface hover:bg-surface-hover text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload CSV / TXT
            </button>

            {rawText.trim() !== '' && (
              <button
                type="button"
                onClick={() => {
                  setRawText('');
                  setPasteCount(0);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rosewood-border bg-rosewood-soft text-rosewood-ink text-xs font-semibold hover:opacity-90 cursor-pointer ml-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}

            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,.tsv,.txt,.json,text/csv,text/plain"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFileUpload(f);
                e.target.value = '';
              }}
            />
          </div>

          <textarea
            rows={6}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Yahan Page 1, Page 2... ka copied Meesho table text (Ctrl+V), CSV data, ya JSON paste karein..."
            className="w-full p-3 rounded-xl border border-line-strong bg-input-bg text-ink placeholder:text-ink-subtle font-mono text-xs focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
          />

          {rawText.trim() !== '' && (
            <div className="rounded-xl border border-line bg-surface-alt/55 p-3 space-y-2 text-xs">
              {preview.total === 0 ? (
                <p className="text-rosewood-ink font-medium">
                  Koi Sub-order ID + Dispatch Date nahi mila. Meesho Ready-to-Ship page ka pura
                  table copy karke paste karein.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-ink">
                      {pasteCount > 1 ? `${pasteCount} pages merged · ` : ''}
                      {preview.total} unique order(s) · {preview.matchedWorkspace} matched in
                      active workspace
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {preview.byDate.map(([lbl, cnt]) => (
                      <span
                        key={lbl}
                        className="px-2 py-0.5 rounded-md bg-surface border border-line text-ink font-semibold tabular-nums"
                      >
                        {lbl}: {cnt}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-line-strong text-xs font-semibold text-ink-muted hover:bg-surface-hover hover:text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || preview.total === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sage text-surface text-xs font-semibold hover:bg-sage-hover disabled:opacity-50 cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : `Apply SLA (${preview.total})`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
