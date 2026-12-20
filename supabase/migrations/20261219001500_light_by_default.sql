-- Light is the default. Everyone was on "system" only because it used to be the default.
alter table public.profiles alter column theme set default 'light';
update public.profiles set theme = 'light' where theme = 'system';
