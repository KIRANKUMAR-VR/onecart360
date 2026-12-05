# Supabase

The app's database lives in the Supabase project **onecart360-mumbai** (region `ap-south-1`).
Migrations in `migrations/` are applied in filename order and describe the whole schema:

| File | What it does |
| --- | --- |
| `20261202100000_core_schema.sql` | Tables: profiles, homes, members, invites, categories, products, inventory, recurring rules, cart, stores, purchases, shared carts, activity log |
| `20261202100100_row_level_security.sql` | Row-level security: only active members of a home reach its rows; owner-only and "can place orders" rules |
| `20261202100200_functions.sql` | Atomic actions: change quantity, record purchase (with kg/g and L/ml conversion), low stock to cart, recurring items, invites, shared cart page, 30-day delete/restore |
| `20261202100300_scheduled_jobs.sql` | Daily jobs (00:30 and 01:00 IST): recurring items to cart, purge data deleted over 30 days ago |
| `20261202100400_seed_catalogue.sql` | 18 template categories and the starter master product list (389 products and variants) |
| `20261202100500_hardening.sql` | Signed-out visitors can read only active products and a shared cart by token; extra indexes |
| `20261202110000_members_and_admin.sql` | Invite links, leaving a home, ownership transfer, admin report of popular free-text items |
| `20261202110100_rejoin_after_removal.sql` | A removed member can be invited and join again |
| `20261202110200_public_template_categories.sql` | Template category names readable without login (for product search) |
| `20261203100000_cart_and_activity.sql` | Cart actions (add, remove, mark bought with partial purchases) and activity logging for items added or removed |
| `20261203110000_mobile_match.sql` | Invites match mobile numbers however they were typed (last 10 digits); one member per number in a home |
| `20261203120000_phase4_accounts.sql` | One account per mobile number; sign-in by mobile (server-only email lookup); delete and restore my account |
| `20261203130000_realtime_live_updates.sql` | Live updates: stock, cart and regular items are published to Supabase Realtime |
| `20261203140000_record_shopping.sql` | Record shopping done without the cart: partly bought cart lines stay, no future dates, activity lists the items |
| `20261203150000_store_accounts.sql` | Phase 6a: stores become accounts approved by OneCart360; a home's usual stores; approved stores near a home; admin review; signed-out shared-cart page closed |
| `20261203160000_store_orders.sql` | Phase 6b: families send their cart to up to 3 stores; stores reply per item with prices; the family approves one (address and phone shared only then); open/closed switch; old shared-cart table removed |
| `20261203170000_feature_switches.sql` | App-wide on/off switches set by admins: WhatsApp cart share and WhatsApp store invite (both start off) |
| `20261203180000_beyond_groceries.sql` | Not only groceries: units pair, box and set; six new categories (gadgets, stationery, kitchenware, tools, clothing, toys and books) with 53 ready-made items |
| `20261203190000_alerts_and_store_leads.sql` | Phone alerts for store orders (push subscriptions per device) and store leads (families suggest a shop, the team adds and tracks shops to bring in) |
| `20261205090000_nightly_tidy_up.sql` | Nightly tidy-up at 01:45 IST: close store requests past 3 days, delete activity older than 18 months and invite links finished over 90 days ago; foreign-key indexes |
| `20261205100000_store_order_delivery.sql` | Phase 6c: delivery steps for stores, Received adds the items to stock as a purchase from the store, mark paid (cash or UPI) and store confirms payment; cancel only before it leaves the store |
| `20261205100100_fix_store_upi_check.sql` | Fix: the UPI ID format check could never pass, so stores could not save a UPI ID |

 Auth email templates (sign-up, password reset, invite, email change) are in `templates/`; see `templates/README.md`.

The rules follow "OneCart360 — Product Requirements & Design (v1)".
The live site uses the Mumbai project (`onecart360-mumbai`). The old `onecart360` project (us-east-1) is paused and due to be deleted.
