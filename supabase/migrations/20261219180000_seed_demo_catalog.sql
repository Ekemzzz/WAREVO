-- =============================================================================
--  Seed the live demo catalog into the core inventory tables
--  Depends on 20261219000000_core_inventory.sql.
-- =============================================================================
/**
 * WHAT THIS IS
 *
 * The 28 SKUs, 5 categories and 6 suppliers that src/data/mockData.js currently
 * renders, written as real rows. Nothing here was typed by hand: every value was
 * read out of the running service layer through productsService.getCatalog(), so
 * the catalog overrides, the generated-pin map and normalize() have all already
 * been applied to what you see below. Transcribing mockData by eye would have
 * reproduced neither the rows you deleted nor the ones you rebranded.
 *
 * Two figures identify this snapshot. Total on hand is 3,146 units and stock
 * value at cost is 85,312.40. Both match the ledger audit taken from the app, so
 * if the verification query at the bottom returns anything else, the seed and the
 * catalog have already drifted apart.
 *
 * THE LEDGER RULES, SO THE SEED FOLLOWS IT
 *
 * products.quantity is owned by stock_movements. guard_product_write() exists to
 * enforce that, and the whole point of the schema is that an on-hand figure
 * always has a reason, a date and an author behind it. So this file inserts every
 * product at quantity ZERO and then calls post_stock_movement() to fill the
 * shelf. That is two statements instead of one column, and it is the only way to
 * seed without teaching the database that some quantities arrive unexplained.
 *
 * Idempotent by the same route. Re-running does not double the stock: the ledger
 * pass only touches SKUs with no movement history, and any SKU that already has
 * one but disagrees with the seed figure is brought to it through adjust_stock(),
 * which records the difference as a count rather than overwriting the number.
 *
 * TWO COLUMNS THIS SEED ADDS, AND WHY THEY ARE HERE
 *
 * categories.sub_categories and suppliers.categories were missing from
 * 20261219000000_core_inventory.sql. Both are read and written by the app today:
 * CategoriesPage renders a sub-category count and searches on the list,
 * SupplierCard and supplierColumns render the stated categories, and each
 * service's normalize() keeps the field rather than deriving it. Without the
 * columns, wiring those pages would silently report every category as having no
 * sub-categories and every supplier as claiming nothing.
 *
 * They are added here rather than in a separate file because the seed cannot
 * carry the data without them, and because the core table definitions are already
 * applied: `create table if not exists` skips an existing table entirely, so
 * editing that file would have made it describe a column the database did not
 * have. An alter is the only statement that reaches a live table.
 *
 * Note what suppliers.categories is NOT. suppliersService also derives
 * `provenCategories` from the categories that appear on real order lines. The
 * stored column is the supplier's own claim; the derived one is what the
 * purchase history has actually tested. DeleteSupplierDialog shows the
 * difference in words, and collapsing them into one column would have thrown
 * away the distinction.
 *
 * WHAT IS DELIBERATELY NOT SEEDED
 *
 * Sales, purchases and their line items. The demo history is generated at module
 * load by generateOrders and generatePurchases, which draw against the live
 * catalog, so those 196 documents are a different set of rows after every product
 * edit and have never been stable enough to export. They are also not what the
 * Products page reads. Seeding the catalog first means wiring one domain and
 * seeing it work; the transaction history is a separate decision with a separate
 * shape, and it should be made against a schema that has already proven itself
 * for masters.
 *
 * The 14 stock movements in mockData likewise: they are history for SKUs whose
 * opening balance this file is only now creating, and replaying them out of order
 * would drive quantities negative before the fill.
 *
 * RUN IT
 *
 * Whole file, in one go. It opens its own transaction and closes it, so a failure
 * anywhere leaves nothing behind. Safe to run twice.
 */

begin;

-- ---- 0. Act as a real session --------------------------------------------
--
-- post_stock_movement() refuses to run without a resolved workspace, because it
-- is security invoker and takes business_id from current_business_id(). The SQL
-- editor has no JWT, so the session is supplied through the same two settings
-- current_user_id() and current_member_email() read before the token: a seam the
-- smoke test proved. Taken from the owner's own membership row rather than
-- hardcoded, so this file works against any project.

do $$
declare
  v_uid   uuid;
  v_email text;
begin
  select m.user_id, lower(m.email) into v_uid, v_email
    from public.business_members m
   where m.role = 'owner' and m.status = 'active' and m.user_id is not null
   limit 1;

  if v_uid is null then
    raise exception 'No active owner membership with a linked auth user. Seed the workspace first.'
      using errcode = 'P0002';
  end if;

  -- Local to this transaction, so the editor is left clean afterwards.
  perform set_config('app.user_id', v_uid::text, true);
  perform set_config('app.member_email', v_email, true);

  if public.current_business_id() is null then
    raise exception 'Session set but no workspace resolved for user %.', v_uid;
  end if;
end $$;


-- ---- 1. The two columns the core schema omitted ---------------------------

alter table public.categories
  add column if not exists sub_categories text[] not null default '{}'::text[];

comment on column public.categories.sub_categories is
  'The sub-divisions a category owns. Edited on the category form and searched by the page. Not derived from products: a sub-category with no SKU yet is still a sub-category.';

alter table public.suppliers
  add column if not exists categories text[] not null default '{}'::text[];

comment on column public.suppliers.categories is
  'What the supplier says they supply. suppliersService derives provenCategories from real order lines and reports the two side by side, so this stays a claim rather than a measurement.';


-- ---- 2. Profiles ----------------------------------------------------------
--
-- Built from the membership rows rather than written as literals, so a display
-- name here cannot disagree with the roster. job_title, locale and time_zone stay
-- null: this person has not chosen them, and settingsService already reports an
-- unset preference as the system default instead of inventing one.

insert into public.profiles (id, display_name)
select m.user_id, nullif(btrim(m.full_name), '')
  from public.business_members m
 where m.status = 'active' and m.user_id is not null
on conflict (id) do update
set display_name = coalesce(excluded.display_name, public.profiles.display_name);


-- ---- 3. Categories --------------------------------------------------------
--
-- First, because products file a category by name and the foreign key will refuse
-- any SKU that quotes a category this section did not create.

insert into public.categories (business_id, name, code, sub_categories, color, image, status)
select public.current_business_id(), v.name, v.code, v.sub_categories, v.color, v.image, v.status
  from (values
  ('Apparel', 'APP', array['Outerwear', 'Knitwear', 'Tops', 'Bottoms', 'Activewear', 'Sleepwear']::text[], '#10b981', '/icons/category-apparel.jpg', 'active'),
  ('Footwear', 'FTW', array['Sneakers', 'Boots', 'Sandals', 'Formal']::text[], '#14b8a6', '/icons/category-footwear.jpg', 'active'),
  ('Electronics', 'ELC', array['Audio', 'Wearables', 'Accessories', 'Chargers']::text[], '#2dd4bf', '/icons/category-electronics.jpg', 'active'),
  ('Home & Kitchen', 'HMK', array['Drinkware', 'Storage', 'Decor', 'Tableware']::text[], '#38bdf8', '/icons/category-home-kitchen.jpg', 'active'),
  ('Accessories', 'ACC', array['Bags', 'Eyewear', 'Belts', 'Hats']::text[], '#6ee7b7', '/icons/category-accessories.jpg', 'active')
       ) as v (name, code, sub_categories, color, image, status)
on conflict (business_id, name) do update
set code          = excluded.code,
    sub_categories = excluded.sub_categories,
    color         = excluded.color,
    image         = excluded.image,
    status        = excluded.status,
    updated_at    = now();


-- ---- 4. Suppliers ---------------------------------------------------------
--
-- rating, onTimeRate, totalSpend and openOrders have no column and no value here:
-- they were demo figures the app now measures from the purchase register, and
-- until that register exists the UI prints "not measured" rather than a number
-- somebody typed.

insert into public.suppliers (business_id, name, contact, email, phone, address, lead_time_days, status, categories)
select public.current_business_id(), v.name, v.contact, v.email, v.phone, v.address,
       v.lead_time_days, v.status, v.categories
  from (values
  ('Northwind Supplies', 'Grace Mwangi', 'grace@northwind.co', '+254 712 448 901', 'Nairobi, KE', 7, 'active', array['Apparel', 'Accessories']::text[]),
  ('Vireo Electronics Ltd', 'Daniel Okochi', 'sales@vireo.io', '+234 803 221 7745', 'Lagos, NG', 14, 'pending', array['Electronics']::text[]),
  ('Coastline Footwear Co', 'Amina Yusuf', 'orders@coastlinefoot.co.tz', '+255 754 990 312', 'Dar es Salaam, TZ', 10, 'active', array['Footwear']::text[]),
  ('Terra Home Goods', 'Peter Ncube', 'hello@terrahome.zw', '+263 77 220 4418', 'Harare, ZW', 21, 'active', array['Home & Kitchen']::text[]),
  ('Sahara Textiles', 'Lina Haddad', 'supply@saharatextiles.ma', '+212 522 310 986', 'Casablanca, MA', 18, 'inactive', array['Apparel']::text[]),
  ('Rift Valley Fabrics', 'Joseph Kimani', 'info@riftvalley.co.ke', '+254 733 605 128', 'Nakuru, KE', 5, 'active', array['Apparel', 'Accessories']::text[])
       ) as v (name, contact, email, phone, address, lead_time_days, status, categories)
on conflict (business_id, name) do update
set contact        = excluded.contact,
    email          = excluded.email,
    phone          = excluded.phone,
    address        = excluded.address,
    lead_time_days = excluded.lead_time_days,
    status         = excluded.status,
    categories     = excluded.categories,
    updated_at     = now();


-- ---- 5. The catalog, at zero ---------------------------------------------
--
-- Held in a temp table first because the quantity belongs to the ledger rather
-- than to this insert, and the pass below needs the target figure after the row
-- has already been written without it.
--
-- `quantity` is absent from the on-conflict list on purpose. A re-run must not be
-- able to move a shelf by writing a number.

create temp table seed_products on commit drop as
select * from (values
  ('MRP-1042', 'Kingskartel Kings-Kartel Stylish Round Neck T-Shirt Black & Brown', 'Two-Tone · Size M', 'Apparel', 'Main Warehouse', 228, 15, 34.5, 79.99, '/products/kingskartel-round-neck-tshirt.jpg', 6, ''),
  ('MRP-1038', 'Mateamoda Men Shoes Women Sneakers Couple Shoes', 'White · Size 42', 'Footwear', 'Location A-2', 64, 15, 41, 94.5, '/products/mateamoda-sneakers.jpg', 4, ''),
  ('MRP-1035', 'Men''s Wrist Watch with Star Calendar', 'Black Mesh', 'Accessories', 'Location B-1', 12, 15, 18.75, 49.9, '/products/mens-wrist-watch-star-calendar.jpg', 0, ''),
  ('MRP-1031', 'Adorable and Beautiful Ladies Short Gown', 'Sage', 'Apparel', 'Main Warehouse', 340, 15, 6.2, 18, '/products/ladies-short-gown.jpg', 5, ''),
  ('MRP-1027', 'Binatone High Speed Blender & Grinder', 'Black', 'Home & Kitchen', 'Location C-3', 5, 15, 12.4, 29.99, '/products/binatone-blender-grinder.jpg', 0, ''),
  ('MRP-1024', 'Huameisi Premium Wireless Bluetooth Headsets', 'White', 'Electronics', 'Location A-1', 86, 15, 22, 59, '/products/huameisi-wireless-headsets.jpg', 8, ''),
  ('MRP-1019', 'Cooperate Business Men''s Leather Luxury Wedding Office Formal Shoes', 'Black · Size 41', 'Footwear', 'Location B-2', 9, 15, 38.9, 119, '/products/cooperate-leather-shoes.jpg', 5, ''),
  ('MRP-1015', 'Hisense Microwave Oven', '20L', 'Home & Kitchen', 'Main Warehouse', 412, 15, 62, 109.99, '/products/hisense-microwave-oven.jpg', 3, ''),
  ('MRP-1012', '3 Pcs Gold Chain Bracelet Set for Women', 'Gold', 'Accessories', 'Location C-1', 48, 15, 3, 4.5, '/products/3-pcs-gold-chain-bracelet-set.jpg', 3, '3 Pcs Gold Chain Bracelet Set for Women, Paperclip Snake Bead Stackable Bracelets Fashion Jewellery Gift'),
  ('MRP-1008', 'Adorable fitted gown for ladies', 'Rust · Size L', 'Apparel', 'Location A-3', 156, 15, 14.6, 42, '/products/ladies-fitted-gown.jpg', 6, ''),
  ('MRP-1001', 'Hisense 124L Double Door Refrigerator', 'Silver', 'Home & Kitchen', 'Location C-2', 8, 15, 200, 350, '/products/hisense-124l-refrigerator.jpg', 2, ''),
  ('MRP-0991', 'Zealot S32 Wireless Speaker', 'Black', 'Electronics', 'Main Warehouse', 73, 15, 16, 45, '/products/zealot-s32-wireless-speaker.jpg', 7, ''),
  ('MRP-1097', 'Brand Brian Zipper sweat shirt', 'Forest · Size S', 'Apparel', 'Location C-2', 249, 15, 4.6, 16.5, '/products/brand-brian-zipper-sweatshirt.jpg', 4, ''),
  ('MRP-1096', 'Men''s Classic Corporate Wedding Style', 'Navy · Size M', 'Apparel', 'Location B-3', 96, 15, 24, 72, '/products/mens-classic-wedding-suit.jpg', 4, ''),
  ('MRP-1095', 'Full Body Shaper Tummy Control Waist Bodysuit', 'Black · Size XL', 'Apparel', 'Location A-3', 10, 15, 17.2, 49.5, '/products/body-shaper-bodysuit.jpg', 1, ''),
  ('MRP-1094', 'ZARSYN Breathable Sports Set', 'Black · Size XL', 'Apparel', 'Main Warehouse', 158, 15, 13.9, 41, '/products/zarsyn-breathable-sports-set.jpg', 2, ''),
  ('MRP-1093', 'Stone Round Designer Shoes Black', 'Black · Size 44', 'Footwear', 'Location A-3', 149, 15, 44, 128, '/products/stone-round-designer-shoes.jpg', 0, ''),
  ('MRP-1092', 'Ladies Classic Flat Slippers', 'Black · Size 30', 'Footwear', 'Location C-3', 106, 15, 26.5, 69, '/products/ladies-classic-flat-slippers.jpg', 4, ''),
  ('MRP-1091', 'New Design Heel Cover Shoe', 'Blue · Size 34', 'Footwear', 'Location B-3', 26, 15, 28, 78, '/products/new-design-heel-cover-shoe.jpg', 3, ''),
  ('MRP-1090', 'Berrykey Men''s Palm Sandals', 'Black · Size 44', 'Footwear', 'Location B-3', 4, 15, 9.4, 27, '/products/berrykey-palm-sandals.jpg', 0, ''),
  ('MRP-1089', 'Leopard Pattern Frameless Glasses', 'Gold & Wood', 'Accessories', 'Location C-3', 35, 15, 2.5, 7, '/products/leopard-pattern-frameless-glasses.jpg', 4, ''),
  ('MRP-1086', 'Gold Original & Sophisticated Gold Jewelry Set', 'Gold', 'Accessories', 'Location A-2', 49, 15, 60, 80, '/products/gold-jewelry-set.jpg', 0, ''),
  ('MRP-1085', 'Jewelry Set 6 Slot Wristwatch + 3 Slot Glasses Case Holder', 'Black', 'Accessories', 'Location B-3', 8, 15, 73, 99, '/products/jewelry-set-case-holder.jpg', 1, ''),
  ('MRP-1084', 'Oraimo Multifunctional Fitness Smart Watch', 'Black', 'Electronics', 'Location B-3', 365, 15, 24, 56, '/products/oraimo-fitness-smart-watch.jpg', 2, ''),
  ('MRP-1083', 'Zealot B38 Noise Cancellation Earphone Wireless Headphone', 'Black', 'Electronics', 'Location C-3', 124, 15, 24, 56, '/products/b38-noise-cancelling-earphone.webp', 3, ''),
  ('MRP-1082', 'Canon EOS 1100D Camera', 'Black', 'Electronics', 'Location C-1', 286, 15, 24, 56, '/products/canon-eos-1100d-camera.jpg', 1, ''),
  ('MRP-1078', 'Restaurant Dining Set', 'Black & Wood', 'Home & Kitchen', 'Location B-2', 20, 15, 50, 75, '/products/restaurant-dining-set.jpg', 1, ''),
  ('MRP-1077', 'Mythco Rechargeable Table Lamp', 'White', 'Home & Kitchen', 'Location B-1', 20, 15, 14.6, 25, '/products/mythco-rechargeable-table-lamp.jpg', 0, '')
) as s (sku, name, variant, category, warehouse, quantity, reorder_point,
        cost_price, selling_price, image, variants, description);

insert into public.products (business_id, sku, name, variant, category, warehouse, quantity,
                             reorder_point, cost_price, selling_price, image, variants, description)
select public.current_business_id(), s.sku::text, s.name::text, s.variant::text, s.category::text,
       s.warehouse::text, 0, s.reorder_point::integer, s.cost_price::numeric(14, 2),
       s.selling_price::numeric(14, 2), s.image::text, s.variants::integer, s.description::text
  from seed_products s
on conflict (business_id, sku) do update
set name          = excluded.name,
    variant       = excluded.variant,
    category      = excluded.category,
    warehouse     = excluded.warehouse,
    reorder_point = excluded.reorder_point,
    cost_price    = excluded.cost_price,
    selling_price = excluded.selling_price,
    image         = excluded.image,
    variants      = excluded.variants,
    description   = excluded.description,
    updated_at    = now();


-- ---- 6. Put the stock on the shelf, through the ledger --------------------
--
-- Two cases, and they must not be confused:
--
--   A SKU with no movement history is new to the database. It gets an inbound
--   entry, which is what an opening balance is, and it carries the date and the
--   author that a bare quantity column could never explain.
--
--   A SKU that already has history but disagrees with the seed figure is a drift
--   case, not a fill. It goes through adjust_stock(), so the difference is
--   recorded as a count with a reason rather than silently overwritten.
--
-- post_stock_movement() is security invoker, so these run under row level
-- security exactly as an app write would, and each takes a row lock on the way.

do $$
declare
  v_biz     text := public.current_business_id();
  v_new     integer := 0;
  v_drift   integer := 0;
  r         record;
begin
  for r in
    select p.id, s.quantity::integer as target, p.warehouse, p.sku,
           exists (select 1 from public.stock_movements m where m.product_id = p.id) as has_history
      from public.products p
      join seed_products s on s.sku = p.sku
     where p.business_id = v_biz
     order by p.sku
  loop
    if not r.has_history then
      if r.target > 0 then
        perform public.post_stock_movement(
          p_product_id => r.id,
          p_type       => 'in',
          p_quantity   => r.target,
          p_reason     => 'Opening balance',
          p_location   => r.warehouse);
        v_new := v_new + 1;
      end if;
    elsif r.target is distinct from (select p2.quantity from public.products p2 where p2.id = r.id) then
      perform public.adjust_stock(
        p_product_id => r.id,
        p_counted    => r.target,
        p_reason     => 'Reconciled to the seeded catalog',
        p_location   => r.warehouse);
      v_drift := v_drift + 1;
    end if;
  end loop;

  raise notice 'Seeded % opening balances and % reconciliations.', v_new, v_drift;
end $$;


-- ---- 7. Read it back ------------------------------------------------------
--
-- "Success" is not the answer. These eight numbers are. Rows 5 and 6 are the ones
-- that matter: they are the totals the app itself reports for this catalog, so
-- matching them proves the seeded rows agree with the register rather than merely
-- existing. Row 8 is the invariant the whole schema is built on -- no shelf figure
-- without a ledger entry behind it -- and it must read 0.
--
-- Expect 5 / 6 / 28 / 28 / 3146 / 85312.40 / 0 / 0. Row 4 assumes every seeded SKU
-- holds stock, which the catalog does today (the smallest quantity is 4); a future
-- catalog containing an out-of-stock row would need that expected value lowered.

select * from (values
  ('1 categories', (select count(*)::text from public.categories
                     where business_id = public.current_business_id()), '5'),
  ('2 suppliers',  (select count(*)::text from public.suppliers
                     where business_id = public.current_business_id()), '6'),
  ('3 products',   (select count(*)::text from public.products
                     where business_id = public.current_business_id()), '28'),
  ('4 with a ledger entry',
                   (select count(*)::text from public.products p
                     where p.business_id = public.current_business_id()
                       and exists (select 1 from public.stock_movements m
                                    where m.product_id = p.id)), '28'),
  ('5 units on hand',
                   (select coalesce(sum(quantity), 0)::text from public.products
                     where business_id = public.current_business_id()), '3146'),
  ('6 stock value at cost',
                   (select coalesce(sum(quantity * cost_price), 0)::text from public.products
                     where business_id = public.current_business_id()), '85312.40'),
  ('7 ledger reconciles',
                   (select count(*)::text from public.stock_movements
                     where new_quantity <> previous_quantity + delta), '0'),
  ('8 shelf matches ledger',
                   (select count(*)::text from public.products p
                     where p.business_id = public.current_business_id()
                       and p.quantity is distinct from (
                             select m.new_quantity from public.stock_movements m
                              where m.product_id = p.id order by m.occurred_at desc, m.id desc limit 1)), '0')
) as v (what, found, expected);

commit;
