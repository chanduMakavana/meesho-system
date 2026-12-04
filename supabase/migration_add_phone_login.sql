-- ============================================================================
-- Run this in Supabase SQL Editor to add Mobile Number + Email Login support
-- ============================================================================

-- 1. Add phone column to sellers table (unique when non-empty)
ALTER TABLE public.sellers
  ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_sellers_phone_unique
  ON public.sellers (phone)
  WHERE phone <> '';

-- 2. Auto-create sellers profile row on signup (stores email, phone, store_name)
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

-- 3. Secure helper RPC to resolve a 10-digit mobile number to login email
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
