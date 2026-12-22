-- The store delivery-distance check runs only as a trigger on stores. Nobody needs to
-- call it directly, so close it to outside callers (security scan finding, 22 Dec 2026).
-- The trigger keeps working: firing a trigger does not need EXECUTE permission.
revoke execute on function public.check_store_delivery_km() from public, anon, authenticated;
