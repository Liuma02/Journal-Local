-- Slide width / height of an imported presentation (16:9 = 1.7778, 4:3 = 1.3333), so the
-- import preview can place extracted screenshots where they sat on the original slide.
alter table public.imported_files
  add column slide_aspect numeric(6, 4) check (slide_aspect is null or (slide_aspect > 0 and slide_aspect < 100));
