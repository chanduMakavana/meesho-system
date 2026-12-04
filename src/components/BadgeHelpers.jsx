import React from 'react';
import { ImagePlus, Package, Store } from 'lucide-react';

const COURIER_STYLES = {
  ValmoPlus: 'bg-[#EAEAF2] text-[#45435E] border-[#D4D4E3]',
  Valmo: 'bg-sage-soft text-sage-ink border-sage-border',
  Delhivery: 'bg-clay-soft text-clay-ink border-clay-border',
  Shadowfax: 'bg-ochre-soft text-ochre-ink border-ochre-border',
  Xpressbees: 'bg-[#E7EFF3] text-[#2D4F62] border-[#CADCE5]',
  'Ecom Express': 'bg-moss-soft text-moss-ink border-moss-border',
  Ekart: 'bg-[#E9EDF3] text-[#354B68] border-[#CFD8E4]',
};

const STORE_STYLES = [
  'bg-sage-soft text-sage-ink border-sage-border',
  'bg-[#EAEAF2] text-[#45435E] border-[#D4D4E3]',
  'bg-[#E7EFF3] text-[#2D4F62] border-[#CADCE5]',
  'bg-clay-soft text-clay-ink border-clay-border',
  'bg-ochre-soft text-ochre-ink border-ochre-border',
  'bg-[#E9EDF3] text-[#354B68] border-[#CFD8E4]',
];

function hashStoreStyle(name) {
  const s = String(name || '').trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  }
  return STORE_STYLES[hash % STORE_STYLES.length];
}

export function StoreBadge({ storeName, className = '' }) {
  const clean = String(storeName || '').trim();
  if (!clean || clean === 'Unassigned Store') return null;
  const style = hashStoreStyle(clean);
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${style} ${className}`}
    >
      <Store className="w-3 h-3 shrink-0" />
      <span className="truncate max-w-[140px]">{clean}</span>
    </span>
  );
}

export function SlaBadge({ slaStatus, slaDate }) {
  if (!slaStatus) return null;
  if (slaStatus === 'cancelled') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-rosewood-soft text-rosewood-ink border border-rosewood-border">
        CANCELLED
      </span>
    );
  }
  if (slaStatus === 'hold') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-ochre-soft text-ochre-ink border border-ochre-border">
        ON HOLD
      </span>
    );
  }
  if (slaStatus === 'shipped') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-sage-soft text-sage-ink border border-sage-border">
        SHIPPED
      </span>
    );
  }
  if (slaStatus === 'overdue') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-rosewood-soft text-rosewood-ink border border-rosewood-border">
        SLA Overdue{slaDate ? ` · ${slaDate}` : ''}
      </span>
    );
  }
  if (slaStatus === 'today') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-moss-soft text-moss-ink border border-moss-border">
        SLA Today{slaDate ? ` · ${slaDate}` : ''}
      </span>
    );
  }
  if (slaStatus === 'upcoming') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-ochre-soft text-ochre-ink border border-ochre-border">
        Upcoming{slaDate ? ` · ${slaDate}` : ''}
      </span>
    );
  }
  return null;
}

export function DispatchBadge({ status, dispatchDate, slaStatus, slaDate }) {
  const slaNode = <SlaBadge slaStatus={slaStatus} slaDate={slaDate} />;
  let pickNode = null;

  if (status === 'matched') {
    pickNode = (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-sage-soft text-sage-ink border border-sage-border">
        In Picklist{dispatchDate ? ` · ${dispatchDate}` : ''}
      </span>
    );
  } else if (status === 'not_in_manifest') {
    pickNode = (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-ochre-soft text-ochre-ink border border-ochre-border">
        Not in Picklist
      </span>
    );
  } else if (status === 'manifest_only') {
    pickNode = (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-sage-soft text-sage-ink border border-sage-border">
        Picklist{dispatchDate ? ` · ${dispatchDate}` : ''}
      </span>
    );
  } else if (status === 'missing_label') {
    pickNode = (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rosewood-soft text-rosewood-ink border border-rosewood-border">
        Missing Label
      </span>
    );
  }

  if (!slaNode && !pickNode) return null;
  return (
    <>
      {slaNode}
      {pickNode}
    </>
  );
}

export function CourierBadge({ courier, className = '' }) {
  const style = COURIER_STYLES[courier] || 'bg-surface-alt text-ink-muted border-line-strong';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${style} ${className}`}
    >
      {courier || 'Other'}
    </span>
  );
}

export function PaymentBadge({ mode }) {
  if (mode === 'COD') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-ochre-soft text-ochre-ink border border-ochre-border">
        COD
      </span>
    );
  }
  if (mode === 'PREPAID') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-moss-soft text-moss-ink border border-moss-border">
        PREPAID
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-surface-alt text-ink-muted border border-line">
      UNKNOWN
    </span>
  );
}

export function ProductThumb({ product, size = 'md', onClick, title }) {
  const dims =
    size === 'xl'
      ? 'w-36 h-36 rounded-xl'
      : size === 'lg'
        ? 'w-20 h-20 rounded-xl'
        : size === 'sm'
          ? 'w-11 h-11 rounded-lg'
          : 'w-14 h-14 rounded-lg';

  const imgUrl = product?.imageDataUrl || '';

  const baseClass = `${dims} shrink-0 border flex items-center justify-center overflow-hidden transition-colors ${
    imgUrl
      ? 'bg-input-bg border-line'
      : 'bg-surface-alt/75 border-dashed border-line-strong text-sage-ink hover:bg-sage-soft'
  } ${onClick ? 'cursor-pointer' : ''}`;

  const content = imgUrl ? (
    <img
      src={imgUrl}
      alt={product?.nickname || product?.sku || 'Product'}
      className="w-full h-full object-contain bg-input-bg"
      loading="lazy"
    />
  ) : (
    <div className="flex flex-col items-center justify-center p-1 text-center">
      {onClick ? <ImagePlus className="w-4 h-4 mb-0.5" /> : <Package className="w-4 h-4 mb-0.5" />}
      {size !== 'sm' && <span className="text-[10px] font-semibold leading-tight">Add Photo</span>}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title || (imgUrl ? 'Click to change photo or nickname' : 'Click to add product photo')}
        aria-label={title || 'Edit product photo'}
        className={baseClass}
      >
        {content}
      </button>
    );
  }

  return <div className={baseClass}>{content}</div>;
}
