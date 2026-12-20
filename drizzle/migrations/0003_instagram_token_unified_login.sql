ALTER TABLE public.instagram_token
  ADD COLUMN instagram_account_id text,
  ADD COLUMN client_business_id text,
  ADD COLUMN expiry_checked_at timestamptz;