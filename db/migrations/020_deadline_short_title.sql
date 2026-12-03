-- 020 Short title of a regulatory deadline, used to label the deadline rows of the back-planning chart.
alter table app.instrument_deadlines add column short_title text;
update app.instrument_deadlines d set short_title = v.t
  from (values ('Art. 12(2)(a)', 'EU operators: source-level report (operated)'), ('Art. 12(2)(b)', 'EU operators: source-level report (non-operated)'),
               ('Art. 12(3)(a)', 'EU operators: verified site-level report'), ('Art. 12(3)(b)', 'Non-operated assets: verified site-level report'),
               ('Art. 28(1)', 'Importers: equivalent MRV'), ('Art. 28(2)', 'Importers: efforts on older contracts'),
               ('Art. 28(3)', 'Commission implementing acts'), ('Art. 28(5)', 'Commission implementing acts'), ('Art. 28(6)', 'Commission implementing acts'),
               ('Art. 29(1)', 'Methane-intensity report'), ('Art. 29(2)', 'Maximum methane-intensity values'), ('Art. 36(1)', 'Commission review report')) as v(a, t)
 where d.article = v.a and d.short_title is null;
