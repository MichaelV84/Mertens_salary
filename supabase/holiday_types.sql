-- Allows two more holiday types: 'double' (election day, 200% all day) and 'none'
-- (turns off an automatic holiday). Widens the check only; no row changes.
begin;
alter table public.holidays drop constraint if exists holidays_holiday_type_check;
alter table public.holidays
  add constraint holidays_holiday_type_check
  check (holiday_type in ('eve', 'full', 'yom_kippur_eve', 'yom_kippur_full', 'double', 'none'));
commit;
