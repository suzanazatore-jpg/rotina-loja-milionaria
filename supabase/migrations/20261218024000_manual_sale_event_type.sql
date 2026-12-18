-- Dedicated event. Never impersonate order.paid or call an existing paid-sale automation.
alter type public.webhook_event_type add value if not exists 'sale.manual_confirmed';
