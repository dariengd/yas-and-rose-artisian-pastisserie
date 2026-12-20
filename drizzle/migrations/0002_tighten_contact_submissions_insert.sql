DROP POLICY "Anyone can submit contact form" ON public.contact_submissions;
CREATE POLICY "Visitors can submit a valid contact form" ON public.contact_submissions
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    char_length(btrim(full_name)) BETWEEN 1 AND 100
    AND email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    AND char_length(email) <= 255
    AND inquiry_type IN ('particular', 'evento', 'cafeteria')
    AND char_length(btrim(message)) BETWEEN 1 AND 1000
    AND (phone IS NULL OR char_length(phone) <= 30)
  );