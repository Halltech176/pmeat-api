-- Add lci_score and ba_score columns to competency_results table
ALTER TABLE "competency_results" ADD COLUMN IF NOT EXISTS "lci_score" DOUBLE PRECISION;
ALTER TABLE "competency_results" ADD COLUMN IF NOT EXISTS "ba_score" DOUBLE PRECISION;
