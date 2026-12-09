import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Save, Trash2, Upload, X } from 'lucide-react';
import { dataService } from '../lib/dataService.js';
import { extractClipboardImageFile, normalizeImageFileToDataUrl } from '../utils/imageHelper.js';

export function ProductEditModal({
  mode,
  uid,
  product,
  allProducts = [],
  onClose,
  onSaved,
  onDeleted,
  onError,
}) {
  const isNew = Boolean(product?.isNew);
  const [sku, setSku] = useState(product?.sku || '');
  const [color, setColor] = useState(product?.color && product.color !== '-' ? product.color : '');
  const [nickname, setNickname] = useState(product?.nickname || '');
  const [rackLocation, setRackLocation] = useState(product?.rackLocation || '');
  const [aliasesText, setAliasesText] = useState((product?.aliases || []).join(', '));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [currentProduct, setCurrentProduct] = useState(product);
  const fileInputRef = useRef(null);
  const uploadHandlerRef = useRef(null);

  useEffect(() => {
    setCurrentProduct(product);
    setSku(product?.sku || '');
    setColor(product?.color && product.color !== '-' ? product.color : '');
    setNickname(product?.nickname || '');
    setRackLocation(product?.rackLocation || '');
    setAliasesText((product?.aliases || []).join(', '));
    setConfirmDelete(false);
  }, [product]);

  useEffect(() => {
    if (!confirmDelete) return undefined;
    const t = setTimeout(() => setConfirmDelete(false), 3000);
    return () => clearTimeout(t);
  }, [confirmDelete]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !saving && !uploading) {
        onClose();
      }
    };
    const onPaste = (e) => {
      const imgFile = extractClipboardImageFile(e.clipboardData);
      if (imgFile && uploadHandlerRef.current) {
        e.preventDefault();
        uploadHandlerRef.current(imgFile);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [onClose, saving, uploading]);

  if (!currentProduct) return null;

  const handleImageUpload = async (fileOrBlob) => {
    setUploading(true);
    try {
      const imageDataUrl = await normalizeImageFileToDataUrl(fileOrBlob, 240);
      if (isNew || !currentProduct.id) {
        setCurrentProduct((prev) => ({ ...prev, imageDataUrl }));
      } else {
        await dataService.updateProduct({
          mode,
          uid,
          productId: currentProduct.id,
          patch: { imageDataUrl },
        });
        const updated = { ...currentProduct, imageDataUrl };
        setCurrentProduct(updated);
        onSaved(updated);
      }
    } catch (err) {
      onError?.(err.message);
    } finally {
      setUploading(false);
    }
  };
  uploadHandlerRef.current = handleImageUpload;

  const handleRemoveImage = async () => {
    setUploading(true);
    try {
      if (isNew || !currentProduct.id) {
        setCurrentProduct((prev) => ({ ...prev, imageDataUrl: '' }));
      } else {
        await dataService.updateProduct({
          mode,
          uid,
          productId: currentProduct.id,
          patch: { imageDataUrl: '' },
        });
        const updated = { ...currentProduct, imageDataUrl: '' };
        setCurrentProduct(updated);
        onSaved(updated);
      }
    } catch (err) {
      onError?.(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleCopyFromProduct = async (sourceId) => {
    const source = allProducts.find((p) => p.id === sourceId);
    if (!source) return;
    setUploading(true);
    try {
      const patch = {
        imageDataUrl: source.imageDataUrl || '',
        ...(!nickname && source.nickname ? { nickname: source.nickname } : {}),
        ...(!rackLocation && source.rackLocation ? { rackLocation: source.rackLocation } : {}),
      };
      if (isNew || !currentProduct.id) {
        setCurrentProduct((prev) => ({ ...prev, ...patch }));
        if (patch.nickname) setNickname(patch.nickname);
        if (patch.rackLocation) setRackLocation(patch.rackLocation);
      } else {
        await dataService.updateProduct({
          mode,
          uid,
          productId: currentProduct.id,
          patch,
        });
        const updated = { ...currentProduct, ...patch };
        setCurrentProduct(updated);
        if (patch.nickname) setNickname(patch.nickname);
        if (patch.rackLocation) setRackLocation(patch.rackLocation);
        onSaved(updated);
      }
    } catch (err) {
      onError?.(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleSaveDetails = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const aliases = aliasesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      if (isNew) {
        const created = await dataService.upsertManualProduct({
          mode,
          uid,
          product: {
            sku,
            color,
            nickname,
            rackLocation,
            aliases,
            imageDataUrl: currentProduct.imageDataUrl || '',
          },
        });
        onSaved(created, true);
        onClose();
      } else {
        const patch = { nickname, rackLocation, aliases };
        await dataService.updateProduct({
          mode,
          uid,
          productId: currentProduct.id,
          patch,
        });
        const updated = { ...currentProduct, ...patch };
        setCurrentProduct(updated);
        onSaved(updated, false);
        onClose();
      }
    } catch (err) {
      onError?.(err.message);
    } finally {
      setSaving(false);
    }
  };

  const mappedOthers = allProducts.filter((p) => p.id !== currentProduct.id && p.imageDataUrl);
  const imgUrl = currentProduct.imageDataUrl || '';

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving && !uploading) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
    >
      <div className="bg-surface rounded-2xl shadow-xl border border-line w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line">
          <div className="min-w-0">
            <h2 id="product-modal-title" className="text-base font-bold text-ink truncate">
              {isNew ? 'Add New Product' : currentProduct.sku || 'Edit Product'}
            </h2>
            {currentProduct.description && (
              <p className="text-xs text-ink-subtle truncate mt-0.5">
                {currentProduct.description}
              </p>
            )}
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

        <form onSubmit={handleSaveDetails} className="p-5 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={async (e) => {
              e.preventDefault();
              setDragOver(false);
              const file = e.dataTransfer?.files?.[0];
              if (file) await handleImageUpload(file);
            }}
            className={`border-2 border-dashed rounded-xl p-4 flex items-center gap-4 transition-colors ${
              dragOver ? 'border-sage bg-sage-soft' : 'border-line-strong bg-surface-alt/45'
            }`}
          >
            <div className="w-20 h-20 rounded-xl bg-input-bg border border-line flex items-center justify-center overflow-hidden shrink-0">
              {imgUrl ? (
                <img
                  src={imgUrl}
                  alt={nickname || currentProduct.sku}
                  className="w-full h-full object-contain"
                />
              ) : (
                <ImagePlus className="w-7 h-7 text-line-strong" />
              )}
            </div>

            <div className="flex-1 space-y-2">
              <p className="text-xs text-ink-subtle">
                Upload image, drag &amp; drop, or press <kbd className="px-1 bg-surface border border-line rounded">Ctrl+V</kbd>
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sage text-surface text-xs font-semibold hover:bg-sage-hover disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {uploading ? 'Saving...' : imgUrl ? 'Change Photo' : 'Upload Photo'}
                </button>
                {imgUrl && (
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={handleRemoveImage}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rosewood-border text-rosewood-ink bg-rosewood-soft hover:opacity-90 text-xs font-medium cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove Photo
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) await handleImageUpload(f);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {mappedOthers.length > 0 && (
            <select
              aria-label="Copy photo from another product"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) handleCopyFromProduct(e.target.value);
                e.target.value = '';
              }}
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-input-bg text-xs text-ink"
            >
              <option value="">Reuse photo from another SKU...</option>
              {mappedOthers.map((other) => (
                <option key={other.id} value={other.id}>
                  {other.nickname || other.sku} ({other.sku})
                </option>
              ))}
            </select>
          )}

          {isNew && (
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label htmlFor="prod-sku" className="block text-xs font-medium text-ink-muted mb-1">
                  SKU Code *
                </label>
                <input
                  id="prod-sku"
                  type="text"
                  required
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="e.g. rAzAhX1_"
                  className="w-full px-3 py-2 rounded-lg border border-line-strong bg-input-bg text-ink placeholder:text-ink-subtle text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                />
              </div>
              <div>
                <label htmlFor="prod-color" className="block text-xs font-medium text-ink-muted mb-1">
                  Color
                </label>
                <input
                  id="prod-color"
                  type="text"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  placeholder="Black"
                  className="w-full px-3 py-2 rounded-lg border border-line-strong bg-input-bg text-ink placeholder:text-ink-subtle text-sm focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label htmlFor="prod-nickname" className="block text-xs font-medium text-ink-muted mb-1">
                Easy Name
              </label>
              <input
                id="prod-nickname"
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="e.g. Black Small Pouch"
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-input-bg text-ink placeholder:text-ink-subtle text-sm focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
              />
            </div>
            <div>
              <label htmlFor="prod-rack" className="block text-xs font-medium text-ink-muted mb-1">
                Rack / Bin
              </label>
              <input
                id="prod-rack"
                type="text"
                value={rackLocation}
                onChange={(e) => setRackLocation(e.target.value)}
                placeholder="A-1"
                className="w-full px-3 py-2 rounded-lg border border-line-strong bg-input-bg text-ink placeholder:text-ink-subtle text-sm focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prod-aliases" className="block text-xs font-medium text-ink-muted mb-1">
              Alias SKUs (optional, comma separated)
            </label>
            <input
              id="prod-aliases"
              type="text"
              value={aliasesText}
              onChange={(e) => setAliasesText(e.target.value)}
              placeholder="e.g. xK92m_, pL44z"
              className="w-full px-3 py-2 rounded-lg border border-line-strong bg-input-bg text-ink placeholder:text-ink-subtle text-xs font-mono focus:outline-none focus:ring-2 focus:ring-sage/30 focus:border-sage"
            />
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-line">
            {onDeleted && !isNew && currentProduct.id ? (
              <button
                type="button"
                disabled={saving || uploading}
                onClick={async () => {
                  if (!confirmDelete) {
                    setConfirmDelete(true);
                    return;
                  }
                  setSaving(true);
                  try {
                    await dataService.deleteProduct({
                      mode,
                      uid,
                      productId: currentProduct.id,
                    });
                    onDeleted(currentProduct);
                    onClose();
                  } catch (err) {
                    onError?.(err.message);
                  } finally {
                    setSaving(false);
                  }
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  confirmDelete
                    ? 'bg-rosewood text-surface hover:bg-rosewood-hover'
                    : 'text-rosewood hover:text-rosewood-hover'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                {confirmDelete ? 'Confirm Delete?' : 'Delete'}
              </button>
            ) : <span />}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-lg border border-line-strong text-xs font-semibold text-ink-muted hover:bg-surface-hover hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sage text-surface text-xs font-semibold hover:bg-sage-hover disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
