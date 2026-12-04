-- ============================================================================
-- Meesho Multi-Seller Order, Courier, State & Photo System (Supabase Schema)
-- Run this once in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Sellers Profile Table
CREATE TABLE IF NOT EXISTS public.sellers (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  store_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.sellers
  ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_sellers_phone_unique
  ON public.sellers (phone)
  WHERE phone <> '';

-- 2. Seller Products & Photo Bank Table
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_key TEXT NOT NULL,
  sku TEXT NOT NULL DEFAULT '',
  aliases TEXT[] NOT NULL DEFAULT '{}',
  description TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '',
  size TEXT NOT NULL DEFAULT '',
  nickname TEXT NOT NULL DEFAULT '',
  rack_location TEXT NOT NULL DEFAULT '',
  image_data_url TEXT NOT NULL DEFAULT '',
  seen_count INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (seller_id, product_key)
);

-- 3. Uploaded Meesho Label & Manifest PDF Batches Table
CREATE TABLE IF NOT EXISTS public.batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  batch_type TEXT NOT NULL DEFAULT 'labels',
  store_name TEXT NOT NULL DEFAULT '',
  dispatch_date TEXT NOT NULL DEFAULT '',
  storage_pdf_path TEXT NOT NULL DEFAULT '',
  total_orders INTEGER NOT NULL DEFAULT 0,
  total_qty INTEGER NOT NULL DEFAULT 0,
  cod_count INTEGER NOT NULL DEFAULT 0,
  prepaid_count INTEGER NOT NULL DEFAULT 0,
  packed_count INTEGER NOT NULL DEFAULT 0,
  courier_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  state_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.batches
  ADD COLUMN IF NOT EXISTS batch_type TEXT NOT NULL DEFAULT 'labels';
ALTER TABLE public.batches
  ADD COLUMN IF NOT EXISTS store_name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.batches
  ADD COLUMN IF NOT EXISTS dispatch_date TEXT NOT NULL DEFAULT '';

-- 4. Individual Parsed Orders Table (Linked to Batch & Seller)
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  page_number INTEGER NOT NULL,
  page_width DOUBLE PRECISION NOT NULL DEFAULT 595.28,
  page_height DOUBLE PRECISION NOT NULL DEFAULT 841.89,
  label_crop_bottom_y DOUBLE PRECISION NOT NULL DEFAULT 470,
  order_no TEXT NOT NULL,
  purchase_order_no TEXT NOT NULL DEFAULT '',
  invoice_no TEXT NOT NULL DEFAULT '',
  order_date TEXT NOT NULL DEFAULT '',
  invoice_date TEXT NOT NULL DEFAULT '',
  dispatch_date TEXT NOT NULL DEFAULT '',
  sla_date TEXT NOT NULL DEFAULT '',
  order_status TEXT NOT NULL DEFAULT '',
  record_type TEXT NOT NULL DEFAULT 'label',
  payment_mode TEXT NOT NULL DEFAULT 'UNKNOWN',
  courier TEXT NOT NULL DEFAULT 'Other',
  awb TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL DEFAULT '',
  customer_city TEXT NOT NULL DEFAULT '',
  customer_state TEXT NOT NULL DEFAULT 'Unknown',
  customer_pincode TEXT NOT NULL DEFAULT '',
  store_name TEXT NOT NULL DEFAULT '',
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_qty INTEGER NOT NULL DEFAULT 1,
  total_amount TEXT NOT NULL DEFAULT '',
  packed BOOLEAN NOT NULL DEFAULT FALSE,
  packed_at TIMESTAMPTZ
);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS dispatch_date TEXT NOT NULL DEFAULT '';
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS sla_date TEXT NOT NULL DEFAULT '';
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS order_status TEXT NOT NULL DEFAULT '';
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS record_type TEXT NOT NULL DEFAULT 'label';

-- Helpful Indexes
CREATE INDEX IF NOT EXISTS idx_products_seller ON public.products (seller_id, seen_count DESC);
CREATE INDEX IF NOT EXISTS idx_batches_seller_date ON public.batches (seller_id, uploaded_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_batch_page ON public.orders (batch_id, page_number ASC);
CREATE INDEX IF NOT EXISTS idx_orders_seller_awb ON public.orders (seller_id, awb);
CREATE INDEX IF NOT EXISTS idx_orders_seller_state ON public.orders (seller_id, customer_state);
CREATE INDEX IF NOT EXISTS idx_orders_seller_courier ON public.orders (seller_id, courier);
CREATE INDEX IF NOT EXISTS idx_orders_seller_store ON public.orders (seller_id, store_name);

-- ============================================================================
-- Row Level Security (Multi-Seller Strict Isolation)
-- ============================================================================

ALTER TABLE public.sellers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Sellers can manage own profile" ON public.sellers;
CREATE POLICY "Sellers can manage own profile"
  ON public.sellers
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS "Sellers can manage own products" ON public.products;
CREATE POLICY "Sellers can manage own products"
  ON public.products
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = seller_id)
  WITH CHECK ((SELECT auth.uid()) = seller_id);

DROP POLICY IF EXISTS "Sellers can manage own batches" ON public.batches;
CREATE POLICY "Sellers can manage own batches"
  ON public.batches
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = seller_id)
  WITH CHECK ((SELECT auth.uid()) = seller_id);

DROP POLICY IF EXISTS "Sellers can manage own orders" ON public.orders;
CREATE POLICY "Sellers can manage own orders"
  ON public.orders
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = seller_id)
  WITH CHECK ((SELECT auth.uid()) = seller_id);

-- ============================================================================
-- Auto-Sync Signup Trigger & Phone-to-Email Login Helper
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_new_seller_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  raw_phone TEXT;
  clean_phone TEXT;
BEGIN
  raw_phone := COALESCE(NEW.raw_user_meta_data->>'phone', '');
  clean_phone := regexp_replace(raw_phone, '\D', '', 'g');
  IF length(clean_phone) > 10 THEN
    clean_phone := right(clean_phone, 10);
  END IF;

  INSERT INTO public.sellers (id, email, phone, store_name, updated_at)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    clean_phone,
    COALESCE(NEW.raw_user_meta_data->>'store_name', ''),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    phone = CASE WHEN EXCLUDED.phone <> '' THEN EXCLUDED.phone ELSE public.sellers.phone END,
    store_name = CASE WHEN EXCLUDED.store_name <> '' THEN EXCLUDED.store_name ELSE public.sellers.store_name END,
    updated_at = NOW();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_seller ON auth.users;
CREATE TRIGGER on_auth_user_created_seller
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_seller_user();

CREATE OR REPLACE FUNCTION public.resolve_seller_login_email(p_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  clean_phone TEXT;
  found_email TEXT;
BEGIN
  clean_phone := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
  IF length(clean_phone) > 10 THEN
    clean_phone := right(clean_phone, 10);
  END IF;
  IF length(clean_phone) <> 10 THEN
    RETURN NULL;
  END IF;

  SELECT s.email INTO found_email
  FROM public.sellers s
  WHERE s.phone = clean_phone
  LIMIT 1;

  RETURN found_email;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_seller_login_email(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_seller_login_email(TEXT) TO anon, authenticated;

-- ============================================================================
-- Realtime Sync Across Seller Devices
-- ============================================================================
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.products;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.batches;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;

-- ============================================================================
-- Optional Storage Bucket for Cross-Device Source PDF Reprinting
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('meesho-pdfs', 'meesho-pdfs', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Sellers upload own PDFs" ON storage.objects;
CREATE POLICY "Sellers upload own PDFs"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'meesho-pdfs'
    AND (SELECT auth.uid())::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Sellers read own PDFs" ON storage.objects;
CREATE POLICY "Sellers read own PDFs"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'meesho-pdfs'
    AND (SELECT auth.uid())::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Sellers update own PDFs" ON storage.objects;
CREATE POLICY "Sellers update own PDFs"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'meesho-pdfs'
    AND (SELECT auth.uid())::text = (storage.foldername(name))[1]
  )
  WITH CHECK (
    bucket_id = 'meesho-pdfs'
    AND (SELECT auth.uid())::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "Sellers delete own PDFs" ON storage.objects;
CREATE POLICY "Sellers delete own PDFs"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'meesho-pdfs'
    AND (SELECT auth.uid())::text = (storage.foldername(name))[1]
  );
