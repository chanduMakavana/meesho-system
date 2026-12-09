import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ClipboardList,
  Download,
  FileText,
  FolderOpen,
  Layers,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { CourierBadge, StoreBadge } from './BadgeHelpers.jsx';

export function HistoryTab({
  batches,
  activeBatchIds = [],
  onSelectSingleBatch,
  onToggleWorkspaceBatch,
  onCombineToday,
  onRenameStore,
  onDownloadOriginalPdf,
  onDeleteBatch,
}) {
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [editingId, setEditingId] = useState(null);
  const [storeInput, setStoreInput] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  useEffect(() => {
    if (!confirmDeleteId) return undefined;
    const t = setTimeout(() => setConfirmDeleteId(null), 3000);
    return () => clearTimeout(t);
  }, [confirmDeleteId]);

  const activeSet = useMemo(() => new Set(activeBatchIds), [activeBatchIds]);

  const filteredBatches = useMemo(() => {
    if (typeFilter === 'LABELS') return batches.filter((b) => b.batchType !== 'manifest');
    if (typeFilter === 'MANIFEST') return batches.filter((b) => b.batchType === 'manifest');
    return batches;
  }, [batches, typeFilter]);

  return (
    <div className="bg-surface border border-line rounded-xl overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-line flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-ink">
            Saved Daily PDFs ({batches.length})
          </h2>
          <p className="text-xs text-ink-subtle mt-0.5">
            Select multiple Store Label PDFs &amp; Manifest PDFs to combine in your workspace. Old
            batches auto-delete after 7 days (product photos stay saved).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-surface-alt p-0.5 rounded-lg">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'LABELS', label: 'Label PDFs' },
              { id: 'MANIFEST', label: 'Manifests' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  typeFilter === t.id
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {batches.length > 0 && (
            <button
              type="button"
              onClick={onCombineToday}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sage text-surface text-xs font-semibold hover:bg-sage-hover cursor-pointer transition-colors"
            >
              <Layers className="w-3.5 h-3.5" />
              Combine Latest Day
            </button>
          )}
        </div>
      </div>

      {filteredBatches.length === 0 ? (
        <div className="p-12 text-center text-ink-subtle text-sm">
          No saved PDFs yet. Upload your Meesho Label or Manifest PDFs to begin.
        </div>
      ) : (
        <div className="divide-y divide-line">
          {filteredBatches.map((b) => {
            const inWorkspace = activeSet.has(b.id);
            const isManifest = b.batchType === 'manifest';
            const isEditing = editingId === b.id;
            return (
              <div
                key={b.id}
                className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                  inWorkspace ? 'bg-sage-soft/45' : 'hover:bg-surface-hover/55'
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${
                        isManifest
                          ? 'bg-moss-soft text-moss-ink border-moss-border'
                          : 'bg-surface-alt text-ink-muted border-line-strong'
                      }`}
                    >
                      {isManifest ? (
                        <ClipboardList className="w-3 h-3" />
                      ) : (
                        <FileText className="w-3 h-3" />
                      )}
                      {isManifest ? 'Manifest' : 'Labels'}
                    </span>

                    <span className="text-sm font-bold text-ink truncate">
                      {b.filename}
                    </span>

                    {b.storeName && !isEditing && <StoreBadge storeName={b.storeName} />}

                    {b.dispatchDate && (
                      <span className="px-2 py-0.5 rounded-md bg-sage-soft text-sage-ink border border-sage-border text-[10px] font-semibold">
                        Dispatch: {b.dispatchDate}
                      </span>
                    )}

                    {inWorkspace && (
                      <span className="px-2 py-0.5 rounded-full bg-sage text-surface text-[10px] font-bold uppercase">
                        Active
                      </span>
                    )}
                  </div>

                  {isEditing && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        onRenameStore?.(b.id, storeInput);
                        setEditingId(null);
                      }}
                      className="flex items-center gap-1.5 pt-1"
                    >
                      <input
                        type="text"
                        value={storeInput}
                        onChange={(e) => setStoreInput(e.target.value)}
                        placeholder="Store / Account Name (e.g. Vakra Style)"
                        className="px-2.5 py-1 rounded-lg border border-line-strong bg-input-bg text-ink text-xs w-60 focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                      />
                      <button
                        type="submit"
                        className="p-1.5 rounded-lg bg-moss text-surface hover:bg-moss-hover cursor-pointer"
                        title="Save store name"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="p-1.5 rounded-lg border border-line-strong text-ink-muted hover:bg-surface-hover cursor-pointer"
                        title="Cancel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  )}

                  <div className="flex flex-wrap items-center gap-3 text-xs text-ink-subtle tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      {Number.isFinite(Date.parse(b.uploadedAt))
                        ? new Date(b.uploadedAt).toLocaleString('en-IN')
                        : '-'}
                    </span>
                    <span className="font-semibold text-ink-muted">
                      {b.totalOrders} orders ({b.totalQty} pcs)
                    </span>
                    <span>
                      Packed: {b.packedCount || 0}/{b.totalOrders}
                    </span>
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(b.id);
                          setStoreInput(b.storeName || '');
                        }}
                        className="inline-flex items-center gap-1 text-ink-subtle hover:text-sage-ink cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        {b.storeName ? 'Edit Store' : 'Set Store'}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {Object.entries(b.courierCounts || {}).map(([name, cnt]) => (
                      <span key={name} className="inline-flex items-center gap-1">
                        <CourierBadge courier={name} />
                        <span className="text-xs font-bold text-ink-muted tabular-nums">
                          {cnt}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleWorkspaceBatch(b.id)}
                    className={`inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                      inWorkspace
                        ? 'bg-moss-soft text-moss-ink border-moss-border hover:opacity-90'
                        : 'bg-surface text-ink-muted border-line-strong hover:bg-surface-hover hover:text-ink'
                    }`}
                  >
                    {inWorkspace ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        In Workspace
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        Combine
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectSingleBatch(b.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sage text-surface text-xs font-semibold hover:bg-sage-hover cursor-pointer transition-colors"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Open Only
                  </button>
                  {onDownloadOriginalPdf && (
                    <button
                      type="button"
                      onClick={() => onDownloadOriginalPdf(b)}
                      title="Download original uploaded PDF"
                      aria-label={`Download ${b.filename}`}
                      className="p-2 rounded-lg border border-line-strong text-ink-muted hover:bg-surface-hover hover:text-ink cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (confirmDeleteId !== b.id) {
                        setConfirmDeleteId(b.id);
                        return;
                      }
                      setConfirmDeleteId(null);
                      onDeleteBatch(b.id);
                    }}
                    title={confirmDeleteId === b.id ? 'Click again to confirm delete' : 'Delete batch'}
                    aria-label={`Delete ${b.filename}`}
                    className={`rounded-lg border cursor-pointer transition-colors ${
                      confirmDeleteId === b.id
                        ? 'px-2.5 py-1.5 text-xs font-semibold bg-rosewood text-surface border-rosewood hover:bg-rosewood-hover'
                        : 'p-2 border-line-strong text-ink-subtle hover:text-rosewood hover:bg-rosewood-soft hover:border-rosewood-border'
                    }`}
                  >
                    {confirmDeleteId === b.id ? 'Confirm?' : <Trash2 className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
