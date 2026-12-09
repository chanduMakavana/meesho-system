import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, ImageOff, Plus, Search, Trash2, Upload } from 'lucide-react';
import {
  buildProductBackupJson,
  parseProductBackupJson,
  triggerTextFileDownload,
} from '../lib/exportHelpers.js';
import { ProductThumb } from './BadgeHelpers.jsx';

export function ProductBankTab({
  products,
  onEditProduct,
  onAddNewProduct,
  onImportProductsBackup,
  onDeleteProduct,
  onError,
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [importing, setImporting] = useState(false);
  const importRef = useRef(null);

  useEffect(() => {
    if (!confirmDeleteId) return undefined;
    const t = setTimeout(() => setConfirmDeleteId(null), 3000);
    return () => clearTimeout(t);
  }, [confirmDeleteId]);

  const stats = useMemo(() => {
    const missing = products.filter((p) => !p.imageDataUrl).length;
    return { total: products.length, missing, mapped: products.length - missing };
  }, [products]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (filter === 'MISSING' && p.imageDataUrl) return false;
      if (filter === 'MAPPED' && !p.imageDataUrl) return false;
      if (!q) return true;
      return [p.sku, p.nickname, p.description, p.color, p.rackLocation, ...(p.aliases || [])]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [products, query, filter]);

  return (
    <div className="space-y-4">
      <div className="bg-surface border border-line rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm font-bold text-ink">
          Products ({stats.mapped} / {stats.total} with photo)
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-52">
            <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search SKU or name..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-line-strong bg-input-bg text-ink placeholder:text-ink-subtle text-xs focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
            />
          </div>
          <div className="inline-flex bg-surface-alt p-0.5 rounded-lg">
            {[
              { id: 'ALL', label: `All (${stats.total})` },
              { id: 'MISSING', label: `No Photo (${stats.missing})` },
              { id: 'MAPPED', label: `Ready (${stats.mapped})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  filter === tab.id ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {onAddNewProduct && (
            <button
              type="button"
              onClick={onAddNewProduct}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sage text-surface text-xs font-semibold hover:bg-sage-hover cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add SKU
            </button>
          )}

          <button
            type="button"
            disabled={products.length === 0}
            onClick={() =>
              triggerTextFileDownload(
                buildProductBackupJson(products),
                `meesho_product_photos_${new Date().toISOString().slice(0, 10)}.json`,
                'application/json;charset=utf-8;',
              )
            }
            title="Download all product photos & nicknames as JSON backup"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface text-xs font-semibold text-ink-muted hover:text-ink hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Backup
          </button>

          {onImportProductsBackup && (
            <>
              <button
                type="button"
                disabled={importing}
                onClick={() => importRef.current?.click()}
                title="Restore product photos from JSON backup"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface text-xs font-semibold text-ink-muted hover:text-ink hover:bg-surface-hover disabled:opacity-50 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {importing ? 'Importing...' : 'Restore'}
              </button>
              <input
                ref={importRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  setImporting(true);
                  try {
                    const txt = await file.text();
                    const entries = parseProductBackupJson(txt);
                    await onImportProductsBackup(entries);
                  } catch (err) {
                    onError?.(err.message || 'Could not import backup JSON.');
                  } finally {
                    setImporting(false);
                  }
                }}
              />
            </>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-surface border border-line rounded-xl p-12 text-center text-ink-subtle">
          <ImageOff className="w-8 h-8 mx-auto mb-2 text-line-strong" />
          <p className="text-sm font-medium text-ink-muted">No products found</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filtered.map((p) => (
            <div
              key={p.id}
              className="bg-surface border border-line rounded-xl p-3.5 flex items-center gap-3.5 hover:border-line-strong transition-colors"
            >
              <ProductThumb
                product={p}
                size="md"
                onClick={() => onEditProduct(p)}
              />

              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-ink truncate">
                  {p.nickname || p.sku || 'Unnamed Product'}
                </div>
                <div className="text-xs text-ink-muted truncate mt-0.5">
                  {[p.sku, p.color !== '-' && p.color, p.rackLocation]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
                {p.description && (
                  <p className="text-[11px] text-ink-subtle truncate mt-0.5">
                    {p.description}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onEditProduct(p)}
                  className="px-2.5 py-1.5 rounded-lg bg-surface-alt hover:bg-surface-hover text-xs font-semibold text-ink cursor-pointer"
                >
                  Edit
                </button>
                {onDeleteProduct && (
                  <button
                    type="button"
                    onClick={() => {
                      if (confirmDeleteId !== p.id) {
                        setConfirmDeleteId(p.id);
                        return;
                      }
                      setConfirmDeleteId(null);
                      onDeleteProduct(p);
                    }}
                    title={confirmDeleteId === p.id ? 'Click again to confirm delete' : 'Delete product'}
                    aria-label={`Delete ${p.nickname || p.sku}`}
                    className={`rounded-lg cursor-pointer transition-colors ${
                      confirmDeleteId === p.id
                        ? 'px-2 py-1 text-[11px] font-semibold bg-rosewood text-surface hover:bg-rosewood-hover'
                        : 'p-1.5 text-ink-subtle hover:text-rosewood hover:bg-rosewood-soft'
                    }`}
                  >
                    {confirmDeleteId === p.id ? 'Confirm?' : <Trash2 className="w-4 h-4" />}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
