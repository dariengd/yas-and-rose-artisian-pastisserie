CREATE TABLE public.instagram_token (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  access_token text NOT NULL,
  seed_fingerprint text NOT NULL,
  expires_at timestamptz,
  refreshed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.instagram_token TO service_role;
ALTER TABLE public.instagram_token ENABLE ROW LEVEL SECURITY;