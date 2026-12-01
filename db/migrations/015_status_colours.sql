-- 015 Clearer distinction between "Candidate solutions" (orange) and "Under validation" (yellow) in charts and dashboard.
update app.vocab_terms set fill = '#F7A85A', text_color = '#3F1F00' where vocab = 'readiness' and code = 'candidate_solutions';
update app.vocab_terms set fill = '#FFEB7A', text_color = '#4A3D00' where vocab = 'readiness' and code = 'under_validation';
