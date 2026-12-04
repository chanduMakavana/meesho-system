-- ============================================================================
-- Run this in Supabase SQL Editor to add Multi-Store & Manifest/Picklist columns
-- ============================================================================

ALTER TABLE public.batches
  ADD COLUMN IF NOT EXISTS batch_type TEXT NOT NULL DEFAULT 'labels';

ALTER TABLE public.batches
  ADD COLUMN IF NOT EXISTS store_name TEXT NOT NULL DEFAULT '';

ALTER TABLE public.batches
  ADD COLUMN IF NOT EXISTS dispatch_date TEXT NOT NULL DEFAULT '';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS dispatch_date TEXT NOT NULL DEFAULT '';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS sla_date TEXT NOT NULL DEFAULT '';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS order_status TEXT NOT NULL DEFAULT '';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS record_type TEXT NOT NULL DEFAULT 'label';

CREATE INDEX IF NOT EXISTS idx_orders_seller_store
  ON public.orders (seller_id, store_name);

CREATE INDEX IF NOT EXISTS idx_batches_seller_type
  ON public.batches (seller_id, batch_type);
