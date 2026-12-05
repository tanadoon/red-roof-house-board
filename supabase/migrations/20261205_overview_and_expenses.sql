-- Add overview/accounting metadata columns to public.tasks and create public.expenses table
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS order_date date,
  ADD COLUMN IF NOT EXISTS frame_type text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS image_type text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_tasks_month ON public.tasks (month);
CREATE INDEX IF NOT EXISTS idx_tasks_order_date ON public.tasks (order_date);

CREATE TABLE IF NOT EXISTS public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_date date NOT NULL,
  month text NOT NULL,
  title text NOT NULL,
  amount numeric NOT NULL DEFAULT 0 CHECK (amount >= 0),
  category text NOT NULL DEFAULT 'อื่น ๆ',
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expenses_month ON public.expenses (month);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON public.expenses (expense_date DESC);

ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'expenses' AND policyname = 'Owners full access to expenses'
  ) THEN
    CREATE POLICY "Owners full access to expenses"
      ON public.expenses
      FOR ALL
      TO authenticated
      USING (public.is_owner())
      WITH CHECK (public.is_owner());
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'expenses'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.expenses;
  END IF;
END $$;
