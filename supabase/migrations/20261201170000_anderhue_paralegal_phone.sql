-- Use the dedicated AnderHue Paralegal number in portal contact cards and
-- client email footers. Purchased in the practice's Twilio account on Dec 1.
update public.ltb_practices
set phone = '(365) 389-4004'
where id = 'anderhue-paralegal';
