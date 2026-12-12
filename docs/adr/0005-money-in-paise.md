# ADR 0005 — Money as integer paise

Date: 2026-12-12 · Status: accepted

All amounts are integers in paise in the database, APIs, events and domain code. Rounding happens once, explicitly
(tax on the platform fee, rounded to the nearest paisa). Formatting with Indian digit grouping (₹12,18,000) happens
only at the edges (UI, notification copy). This removes floating-point drift from fee and saving calculations.
