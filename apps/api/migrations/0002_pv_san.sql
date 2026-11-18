-- The line in SAN, written by the pipeline, so the Worker needs no chess library.
ALTER TABLE positions ADD COLUMN pv_san TEXT NOT NULL DEFAULT '';
