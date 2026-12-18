// ---------------------------------------------------------------------------
// Realistic placeholder data for the Step 2 visual build.
// Every export here is replaced by Supabase queries in later steps —
// components should receive this data via props or service calls only.
// ---------------------------------------------------------------------------

export const currentUser = {
  name: 'Ada Kariuki',
  role: 'Inventory Manager',
  initials: 'AK',
  // The address the team roster matches a membership row against. The
  // authoritative answer for "what may this person do" is that row, read through
  // teamService — never this object, which is display data only.
  email: 'ada@warevo.app',
  // Every record a user creates belongs to one business. The authentication
  // step replaces this with the session's org claim (see sessionService.js).
  business: {
    id: 'biz_ada_retail_01',
    name: 'Ada Retail Group',
    plan: 'standard',
  },
}

export const categoryColors = {
  Apparel: '#34d399',
  Footwear: '#2dd4bf',
  Accessories: '#38bdf8',
  Electronics: '#a78bfa',
  'Home & Kitchen': '#f59e0b',
}

const baseProducts = [
  {
    id: 1,
    sku: 'MRP-1042',
    name: 'Kingskartel Kings-Kartel Stylish Round Neck T-Shirt Black & Brown',
    variant: 'Two-Tone · Size M',
    category: 'Apparel',
    quantity: 228,
    warehouse: 'Main Warehouse',
    costPrice: 34.5,
    sellingPrice: 79.99,
    modifiedTime: '1:00 PM',
    modifiedDate: 'Dec 10, 2026',
    status: 'in',
  },
  {
    id: 2,
    sku: 'MRP-1038',
    name: 'Mateamoda Men Shoes Women Sneakers Couple Shoes',
    variant: 'White · Size 42',
    category: 'Footwear',
    quantity: 64,
    warehouse: 'Location A-2',
    costPrice: 41.0,
    sellingPrice: 94.5,
    modifiedTime: '11:20 AM',
    modifiedDate: 'Dec 10, 2026',
    status: 'in',
  },
  {
    id: 3,
    sku: 'MRP-1035',
    name: 'Men\'s Wrist Watch with Star Calendar',
    variant: 'Black Mesh',
    category: 'Accessories',
    quantity: 12,
    warehouse: 'Location B-1',
    costPrice: 18.75,
    sellingPrice: 49.9,
    modifiedTime: '9:45 AM',
    modifiedDate: 'Dec 09, 2026',
    status: 'low',
  },
  {
    id: 4,
    sku: 'MRP-1031',
    name: 'Adorable and Beautiful Ladies Short Gown',
    variant: 'Sage',
    category: 'Apparel',
    quantity: 340,
    warehouse: 'Main Warehouse',
    costPrice: 6.2,
    sellingPrice: 18.0,
    modifiedTime: '4:10 PM',
    modifiedDate: 'Dec 08, 2026',
    status: 'in',
  },
  {
    id: 5,
    sku: 'MRP-1027',
    name: 'Binatone High Speed Blender & Grinder',
    variant: 'Black',
    category: 'Home & Kitchen',
    quantity: 5,
    warehouse: 'Location C-3',
    costPrice: 12.4,
    sellingPrice: 29.99,
    modifiedTime: '2:30 PM',
    modifiedDate: 'Dec 08, 2026',
    status: 'low',
  },
  {
    id: 6,
    sku: 'MRP-1024',
    name: 'Huameisi Premium Wireless Bluetooth Headsets',
    variant: 'White',
    category: 'Electronics',
    quantity: 86,
    warehouse: 'Location A-1',
    costPrice: 22.0,
    sellingPrice: 59.0,
    modifiedTime: '1:05 PM',
    modifiedDate: 'Dec 07, 2026',
    status: 'in',
  },
  {
    id: 7,
    sku: 'MRP-1019',
    name: 'Cooperate Business Men\'s Leather Luxury Wedding Office Formal Shoes',
    variant: 'Black · Size 41',
    category: 'Footwear',
    quantity: 9,
    warehouse: 'Location B-2',
    costPrice: 38.9,
    sellingPrice: 119.0,
    modifiedTime: '10:40 AM',
    modifiedDate: 'Dec 07, 2026',
    status: 'low',
  },
  {
    id: 8,
    sku: 'MRP-1015',
    name: 'Hisense Microwave Oven',
    variant: '20L',
    category: 'Home & Kitchen',
    quantity: 412,
    warehouse: 'Main Warehouse',
    costPrice: 62.0,
    sellingPrice: 109.99,
    modifiedTime: '5:15 PM',
    modifiedDate: 'Dec 06, 2026',
    status: 'in',
  },
  {
    id: 9,
    sku: 'MRP-1012',
    name: '3 Pcs Gold Chain Bracelet Set for Women',
    variant: 'Gold',
    description: '3 Pcs Gold Chain Bracelet Set for Women, Paperclip Snake Bead Stackable Bracelets Fashion Jewellery Gift',
    category: 'Accessories',
    quantity: 48,
    warehouse: 'Location C-1',
    costPrice: 3.0,
    sellingPrice: 4.5,
    modifiedTime: '12:00 PM',
    modifiedDate: 'Dec 05, 2026',
    status: 'in',
  },
  {
    id: 10,
    sku: 'MRP-1008',
    name: 'Adorable fitted gown for ladies',
    variant: 'Rust · Size L',
    category: 'Apparel',
    quantity: 156,
    warehouse: 'Location A-3',
    costPrice: 14.6,
    sellingPrice: 42.0,
    modifiedTime: '3:20 PM',
    modifiedDate: 'Dec 05, 2026',
    status: 'in',
  },
  {
    id: 12,
    sku: 'MRP-1001',
    name: 'Hisense 124L Double Door Refrigerator',
    variant: 'Silver',
    category: 'Home & Kitchen',
    quantity: 8,
    warehouse: 'Location C-2',
    costPrice: 200.0,
    sellingPrice: 350.0,
    modifiedTime: '4:55 PM',
    modifiedDate: 'Dec 03, 2026',
    status: 'low',
  },
  {
    id: 14,
    sku: 'MRP-0991',
    name: 'Zealot S32 Wireless Speaker',
    variant: 'Black',
    category: 'Electronics',
    quantity: 73,
    warehouse: 'Main Warehouse',
    costPrice: 16.0,
    sellingPrice: 45.0,
    modifiedTime: '8:45 AM',
    modifiedDate: 'Dec 01, 2026',
    status: 'in',
  },
]

// Quantities at or below this read as low stock — shared by the mock
// generator, the dashboard service and the stock pages so they cannot drift.
export const LOW_STOCK_THRESHOLD = 15

// ---------------------------------------------------------------------------
// Generated history
//
// Deterministic (seeded) records so the dashboard has enough volume and a real
// time axis. Every KPI, chart and list on the dashboard is DERIVED from these
// rows in src/services/dashboardService.js — no figure is written into a
// component. Dates are relative to load time so the demo never looks stale.
// Replaced by Supabase queries in the data-access step.
// ---------------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000
const CLOCK = new Date()

/** Tiny LCG — stable output means stable screenshots and tests. */
function seeded(seed) {
  let value = seed >>> 0
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0
    return value / 4294967296
  }
}

const pick = (list, random) => list[Math.floor(random() * list.length)]

const dateLabel = (daysAgo) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: '2-digit', year: 'numeric' }).format(
    new Date(CLOCK.getTime() - daysAgo * DAY_MS),
  )

const timeLabel = (random) => {
  const hour = 8 + Math.floor(random() * 11)
  const minute = [0, 5, 12, 20, 34, 41, 48, 55][Math.floor(random() * 8)]
  const suffix = hour > 12 ? 'PM' : 'AM'
  return `${((hour + 11) % 12) + 1}:${String(minute).padStart(2, '0')} ${suffix}`
}

const warehouseNames = [
  'Main Warehouse',
  'Location A-1',
  'Location A-2',
  'Location A-3',
  'Location B-1',
  'Location B-2',
  'Location B-3',
  'Location C-1',
  'Location C-2',
  'Location C-3',
]

const variantPool = {
  Apparel: ['Black · Size S', 'Navy · Size M', 'Forest · Size L', 'Sand · Size XL', 'Charcoal'],
  Footwear: ['Grey · Size 42', 'Tan · Size 44', 'Black · Size 40', 'Slate · Size 45'],
  Accessories: ['Matte Black', 'Tan', 'Clear', 'Steel'],
  Electronics: ['Black', 'White', 'Graphite', 'Midnight'],
  'Home & Kitchen': ['Steel', 'Natural', 'Sage', 'Charcoal'],
}

// [category, name, cost, selling price] — the rest of each row is generated.
const catalogPlan = [
  ['Apparel', 'Brand Brian Zipper sweat shirt', 4.6, 16.5],
  ['Apparel', 'Men\'s Classic Corporate Wedding Style', 24.0, 72.0],
  ['Apparel', 'Full Body Shaper Tummy Control Waist Bodysuit', 17.2, 49.5],
  ['Apparel', 'ZARSYN Breathable Sports Set', 13.9, 41.0],
  ['Footwear', 'Stone Round Designer Shoes Black', 44.0, 128.0],
  ['Footwear', 'Ladies Classic Flat Slippers', 26.5, 69.0],
  ['Footwear', 'New Design Heel Cover Shoe', 28.0, 78.0],
  ['Footwear', 'Berrykey Men\'s Palm Sandals', 9.4, 27.0],
  ['Accessories', 'Leopard Pattern Frameless Glasses', 2.5, 7.0],
  ['Accessories', 'Gold Original & Sophisticated Gold Jewelry Set', 60.0, 80.0],
  ['Accessories', 'Jewelry Set 6 Slot Wristwatch + 3 Slot Glasses Case Holder', 73.0, 99.0],
  ['Electronics', 'Oraimo Multifunctional Fitness Smart Watch', 24.0, 56.0],
  ['Electronics', 'Zealot B38 Noise Cancellation Earphone Wireless Headphone', 24.0, 56.0],
  ['Electronics', 'Canon EOS 1100D Camera', 24.0, 56.0],
  ['Home & Kitchen', 'Restaurant Dining Set', 50.0, 75.0],
  ['Home & Kitchen', 'Mythco Rechargeable Table Lamp', 14.6, 25.0],
]

// Eighteen tuples have been dropped from catalogPlan above: three Electronics SKUs
// (Action Camera Mount Kit, Travel Adapter Pro, Fitness Tracker Band), three
// Apparel ones (Ripstop Trail Shirt, Merino Base Layer, Softshell Rain Jacket),
// two Accessories ones (Trail Cap Organic, Leather Belt Woven), four Home &
// Kitchen ones (Chef Knife 8in, Storage Jar Bamboo Lid, Cotton Tea Towels 4-Pack,
// Stoneware Mug Set) and six Sports ones (Cork Yoga Block, Insulated Cycling
// Bottle, Adjustable Dumbbell Pair, Resistance Band Set, Trail Trekking Poles,
// Jump Rope Speed) — the whole Sports category.
// Because the generated rows draw from one seeded stream in plan order, removing a
// tuple re-rolls every row after it and shifts its derived SKU — so the surviving
// rows are pinned here to the figures they held beforehand. Keyed by name rather
// than SKU, since the SKU is exactly what a shift changes.
const generatedPin = {
  'Restaurant Dining Set': {
    id: 122, sku: 'MRP-1078', variant: 'Black & Wood', quantity: 20, warehouse: 'Location B-2',
    modifiedTime: '10:12 AM', modifiedDate: 'Nov 07, 2026', addedDate: 'Oct 19, 2026', variants: 1,
  },
  'Mythco Rechargeable Table Lamp': {
    id: 123, sku: 'MRP-1077', variant: 'White', quantity: 20, warehouse: 'Location B-1',
    modifiedTime: '10:05 AM', modifiedDate: 'Sep 02, 2026', addedDate: 'Aug 20, 2026', variants: 0,
  },
  'Brand Brian Zipper sweat shirt': {
    id: 103, sku: 'MRP-1097', variant: 'Forest · Size S', quantity: 249, warehouse: 'Location C-2',
    modifiedTime: '2:48 PM', modifiedDate: 'Aug 08, 2026', addedDate: 'Aug 07, 2026', variants: 4,
  },
  'Men\'s Classic Corporate Wedding Style': {
    id: 104, sku: 'MRP-1096', variant: 'Navy · Size M', quantity: 96, warehouse: 'Location B-3',
    modifiedTime: '6:12 PM', modifiedDate: 'Dec 12, 2026', addedDate: 'Nov 12, 2026', variants: 4,
  },
  'Full Body Shaper Tummy Control Waist Bodysuit': {
    id: 105, sku: 'MRP-1095', variant: 'Black · Size XL', quantity: 10, warehouse: 'Location A-3',
    modifiedTime: '10:12 AM', modifiedDate: 'Aug 21, 2026', addedDate: 'Jul 16, 2026', variants: 1,
  },
  'ZARSYN Breathable Sports Set': {
    id: 106, sku: 'MRP-1094', variant: 'Black · Size XL', quantity: 158, warehouse: 'Main Warehouse',
    modifiedTime: '9:34 AM', modifiedDate: 'Oct 10, 2026', addedDate: 'Sep 29, 2026', variants: 2,
  },
  'Stone Round Designer Shoes Black': {
    id: 107, sku: 'MRP-1093', variant: 'Black · Size 44', quantity: 149, warehouse: 'Location A-3',
    modifiedTime: '11:34 AM', modifiedDate: 'Sep 03, 2026', addedDate: 'Aug 07, 2026', variants: 0,
  },
  'Ladies Classic Flat Slippers': {
    id: 108, sku: 'MRP-1092', variant: 'Black · Size 30', quantity: 106, warehouse: 'Location C-3',
    modifiedTime: '4:34 PM', modifiedDate: 'Aug 08, 2026', addedDate: 'Jul 17, 2026', variants: 4,
  },
  'New Design Heel Cover Shoe': {
    id: 109, sku: 'MRP-1091', variant: 'Blue · Size 34', quantity: 26, warehouse: 'Location B-3',
    modifiedTime: '4:20 PM', modifiedDate: 'Aug 24, 2026', addedDate: 'Jul 21, 2026', variants: 3,
  },
  'Berrykey Men\'s Palm Sandals': {
    id: 110, sku: 'MRP-1090', variant: 'Black · Size 44', quantity: 4, warehouse: 'Location B-3',
    modifiedTime: '3:34 PM', modifiedDate: 'Aug 06, 2026', addedDate: 'Jul 27, 2026', variants: 0,
  },
  'Leopard Pattern Frameless Glasses': {
    id: 111, sku: 'MRP-1089', variant: 'Gold & Wood', quantity: 35, warehouse: 'Location C-3',
    modifiedTime: '9:48 AM', modifiedDate: 'Jul 25, 2026', addedDate: 'Jul 12, 2026', variants: 4,
  },
  'Gold Original & Sophisticated Gold Jewelry Set': {
    id: 114, sku: 'MRP-1086', variant: 'Gold', quantity: 49, warehouse: 'Location A-2',
    modifiedTime: '4:12 PM', modifiedDate: 'Aug 27, 2026', addedDate: 'Aug 07, 2026', variants: 0,
  },
  'Jewelry Set 6 Slot Wristwatch + 3 Slot Glasses Case Holder': {
    id: 115, sku: 'MRP-1085', variant: 'Black', quantity: 8, warehouse: 'Location B-3',
    modifiedTime: '10:12 AM', modifiedDate: 'Aug 08, 2026', addedDate: 'Jul 28, 2026', variants: 1,
  },
  'Oraimo Multifunctional Fitness Smart Watch': {
    id: 116, sku: 'MRP-1084', variant: 'Black', quantity: 365, warehouse: 'Location B-3',
    modifiedTime: '3:05 PM', modifiedDate: 'Oct 03, 2026', addedDate: 'Aug 25, 2026', variants: 2,
  },
  'Zealot B38 Noise Cancellation Earphone Wireless Headphone': {
    id: 117, sku: 'MRP-1083', variant: 'Black', quantity: 124, warehouse: 'Location C-3',
    modifiedTime: '9:34 AM', modifiedDate: 'Nov 29, 2026', addedDate: 'Oct 22, 2026', variants: 3,
  },
  'Canon EOS 1100D Camera': {
    id: 118, sku: 'MRP-1082', variant: 'Black', quantity: 286, warehouse: 'Location C-1',
    modifiedTime: '6:55 PM', modifiedDate: 'Nov 22, 2026', addedDate: 'Oct 19, 2026', variants: 1,
  },
}

const catalogRandom = seeded(20261211)

const generatedProducts = catalogPlan.map(([category, name, costPrice, sellingPrice], index) => {
  const roll = catalogRandom()
  const quantity =
    roll < 0.1 ? 0 : roll < 0.3 ? 1 + Math.floor(catalogRandom() * LOW_STOCK_THRESHOLD) : 20 + Math.floor(catalogRandom() * 380)
  const ageDays = 2 + Math.floor(catalogRandom() * 150)
  // Every draw the row used is still taken, so the stream stays aligned for the
  // rows that follow; the pin is merged once the roll is complete.
  const rolled = {
    id: 100 + index,
    sku: `MRP-${1100 - index}`,
    name,
    variant: pick(variantPool[category], catalogRandom),
    category,
    quantity,
    warehouse: pick(warehouseNames, catalogRandom),
    costPrice,
    sellingPrice,
    modifiedTime: timeLabel(catalogRandom),
    modifiedDate: dateLabel(ageDays),
    addedDate: dateLabel(ageDays + Math.floor(catalogRandom() * 40)),
    variants: Math.floor(catalogRandom() * 6),
  }
  const row = { ...rolled, ...generatedPin[name] }
  // Status always follows the quantity that finally landed on the row.
  return {
    ...row,
    status: row.quantity === 0 ? 'out' : row.quantity <= LOW_STOCK_THRESHOLD ? 'low' : 'in',
  }
})

// Variant counts per SKU — rendered as badges in the inventory table (Step 3).
const variantsBySku = {
  'MRP-1042': 6,
  'MRP-1038': 4,
  'MRP-1035': 0,
  'MRP-1031': 5,
  'MRP-1027': 0,
  'MRP-1024': 8,
  'MRP-1019': 5,
  'MRP-1015': 3,
  'MRP-1012': 3,
  'MRP-1008': 6,
  'MRP-1001': 2,
  'MRP-0991': 7,
}

// Per-SKU overrides merged into every catalog row, whichever source it came from:
// the photo shown instead of the initials tile, and an explicit colour/size
// instead of the pick from variantPool. Keep product photos here rather than
// inline on a seed object so there is one place to look for them.
const catalogOverrides = {
  'MRP-1085': { image: '/products/jewelry-set-case-holder.jpg' },
  'MRP-1086': { image: '/products/gold-jewelry-set.jpg' },
  'MRP-1089': { image: '/products/leopard-pattern-frameless-glasses.jpg' },
  'MRP-1012': { image: '/products/3-pcs-gold-chain-bracelet-set.jpg' },
  'MRP-1035': { image: '/products/mens-wrist-watch-star-calendar.jpg' },
  'MRP-1077': {
    image: '/products/mythco-rechargeable-table-lamp.jpg',
  },
  'MRP-1078': {
    image: '/products/restaurant-dining-set.jpg',
  },
  'MRP-1001': {
    image: '/products/hisense-124l-refrigerator.jpg',
  },
  'MRP-1015': {
    image: '/products/hisense-microwave-oven.jpg',
  },
  'MRP-1027': {
    image: '/products/binatone-blender-grinder.jpg',
  },
  'MRP-1094': {
    image: '/products/zarsyn-breathable-sports-set.jpg',
  },
  'MRP-1095': {
    image: '/products/body-shaper-bodysuit.jpg',
  },
  'MRP-1096': {
    image: '/products/mens-classic-wedding-suit.jpg',
  },
  'MRP-1097': {
    image: '/products/brand-brian-zipper-sweatshirt.jpg',
  },
  'MRP-1008': {
    image: '/products/ladies-fitted-gown.jpg',
  },
  'MRP-1031': {
    image: '/products/ladies-short-gown.jpg',
  },
  'MRP-1042': {
    image: '/products/kingskartel-round-neck-tshirt.jpg',
  },
  'MRP-1038': {
    image: '/products/mateamoda-sneakers.jpg',
  },
  'MRP-1019': {
    image: '/products/cooperate-leather-shoes.jpg',
  },
  'MRP-1024': {
    image: '/products/huameisi-wireless-headsets.jpg',
  },
  'MRP-0991': {
    image: '/products/zealot-s32-wireless-speaker.jpg',
  },
  'MRP-1093': {
    image: '/products/stone-round-designer-shoes.jpg',
    variant: 'Black · Size 44',
  },
  'MRP-1092': {
    image: '/products/ladies-classic-flat-slippers.jpg',
    variant: 'Black · Size 30',
  },
  'MRP-1091': {
    image: '/products/new-design-heel-cover-shoe.jpg',
    variant: 'Blue · Size 34',
  },
  'MRP-1090': {
    image: '/products/berrykey-palm-sandals.jpg',
    variant: 'Black · Size 44',
  },
  'MRP-1084': {
    image: '/products/oraimo-fitness-smart-watch.jpg',
    variant: 'Black',
  },
  'MRP-1083': {
    image: '/products/b38-noise-cancelling-earphone.webp',
    variant: 'Black',
  },
  'MRP-1082': {
    image: '/products/canon-eos-1100d-camera.jpg',
    variant: 'Black',
  },
}

export const products = [...baseProducts, ...generatedProducts].map((product) => ({
  ...product,
  variants: variantsBySku[product.sku] ?? product.variants ?? 0,
  ...catalogOverrides[product.sku],
}))

// Darker tints used for initials inside light product tiles.
export const thumbColors = {
  Apparel: '#059669',
  Footwear: '#0d9488',
  Accessories: '#0284c7',
  Electronics: '#7c3aed',
  'Home & Kitchen': '#b45309',
}

export const recentActivities = [
  {
    id: 1,
    type: 'stock-in',
    text: 'Received 120 units of Hisense Microwave Oven',
    meta: 'PO-117 · Main Warehouse',
    time: '12 min ago',
  },
  {
    id: 2,
    type: 'sale',
    text: 'Sale SO-2311 completed, 8 items · $412.60',
    meta: 'Counter sale',
    time: '48 min ago',
  },
  {
    id: 3,
    type: 'purchase',
    text: 'Purchase order PO-118 sent to Northwind Supplies',
    meta: '14 line items',
    time: '2 hours ago',
  },
  {
    id: 4,
    type: 'adjustment',
    text: 'Stock adjustment: Adorable and Beautiful Ladies Short Gown +25',
    meta: 'Cycle count · Location A-1',
    time: '5 hours ago',
  },
  {
    id: 5,
    type: 'alert',
    text: 'Low stock alert: Cooperate Business Men\'s Leather Luxury Wedding Office Formal Shoes (9 left)',
    meta: 'Reorder point: 15',
    time: 'Yesterday, 4:40 PM',
  },
  {
    id: 6,
    type: 'supplier',
    text: 'New supplier registered: Vireo Electronics Ltd',
    meta: 'Pending verification',
    time: 'Yesterday, 9:12 AM',
  },
]

// Notifications are no longer seed data. Step 13 stores them: notificationsService
// raises alerts from the stock ledger and the two registers and persists each row
// with its own read state, because "has anybody seen this" is a fact no demo list
// can stand in for.

// ---------------------------------------------------------------------------
// Step 4 — module datasets. Shapes mirror the intended Supabase tables so the
// services layer can swap these out without touching page code.
// ---------------------------------------------------------------------------

export const categories = [
  {
    id: 1,
    name: 'Apparel',
    code: 'APP',
    products: 424,
    subCategories: ['Outerwear', 'Knitwear', 'Tops', 'Bottoms', 'Activewear', 'Sleepwear'],
    stockValue: 168420,
    color: '#10b981',
    image: '/icons/category-apparel.jpg',
    status: 'active',
  },
  {
    id: 2,
    name: 'Footwear',
    code: 'FTW',
    products: 274,
    subCategories: ['Sneakers', 'Boots', 'Sandals', 'Formal'],
    stockValue: 106125,
    color: '#14b8a6',
    image: '/icons/category-footwear.jpg',
    status: 'active',
  },
  {
    id: 3,
    name: 'Electronics',
    code: 'ELC',
    products: 225,
    subCategories: ['Audio', 'Wearables', 'Accessories', 'Chargers'],
    stockValue: 96480,
    color: '#2dd4bf',
    image: '/icons/category-electronics.jpg',
    status: 'active',
  },
  {
    id: 4,
    name: 'Home & Kitchen',
    code: 'HMK',
    products: 175,
    subCategories: ['Drinkware', 'Storage', 'Decor', 'Tableware'],
    stockValue: 74210,
    color: '#38bdf8',
    image: '/icons/category-home-kitchen.jpg',
    status: 'active',
  },
  {
    id: 5,
    name: 'Accessories',
    code: 'ACC',
    products: 87,
    subCategories: ['Bags', 'Eyewear', 'Belts', 'Hats'],
    stockValue: 26340,
    color: '#6ee7b7',
    image: '/icons/category-accessories.jpg',
    status: 'active',
  },
]

export const suppliers = [
  {
    id: 1,
    name: 'Northwind Supplies',
    contact: 'Grace Mwangi',
    email: 'grace@northwind.co',
    phone: '+254 712 448 901',
    location: 'Nairobi, KE',
    categories: ['Apparel', 'Accessories'],
    leadTimeDays: 7,
    onTimeRate: 96,
    openOrders: 4,
    totalSpend: 128400,
    rating: 4.8,
    status: 'active',
  },
  {
    id: 2,
    name: 'Vireo Electronics Ltd',
    contact: 'Daniel Okochi',
    email: 'sales@vireo.io',
    phone: '+234 803 221 7745',
    location: 'Lagos, NG',
    categories: ['Electronics'],
    leadTimeDays: 14,
    onTimeRate: 88,
    openOrders: 2,
    totalSpend: 96120,
    rating: 4.2,
    status: 'pending',
  },
  {
    id: 3,
    name: 'Coastline Footwear Co',
    contact: 'Amina Yusuf',
    email: 'orders@coastlinefoot.co.tz',
    phone: '+255 754 990 312',
    location: 'Dar es Salaam, TZ',
    categories: ['Footwear'],
    leadTimeDays: 10,
    onTimeRate: 92,
    openOrders: 3,
    totalSpend: 84300,
    rating: 4.5,
    status: 'active',
  },
  {
    id: 4,
    name: 'Terra Home Goods',
    contact: 'Peter Ncube',
    email: 'hello@terrahome.zw',
    phone: '+263 77 220 4418',
    location: 'Harare, ZW',
    categories: ['Home & Kitchen'],
    leadTimeDays: 21,
    onTimeRate: 74,
    openOrders: 1,
    totalSpend: 41870,
    rating: 3.6,
    status: 'active',
  },
  {
    id: 5,
    name: 'Sahara Textiles',
    contact: 'Lina Haddad',
    email: 'supply@saharatextiles.ma',
    phone: '+212 522 310 986',
    location: 'Casablanca, MA',
    categories: ['Apparel'],
    leadTimeDays: 18,
    onTimeRate: 81,
    openOrders: 0,
    totalSpend: 33940,
    rating: 4.0,
    status: 'inactive',
  },
  {
    id: 6,
    name: 'Rift Valley Fabrics',
    contact: 'Joseph Kimani',
    email: 'info@riftvalley.co.ke',
    phone: '+254 733 605 128',
    location: 'Nakuru, KE',
    categories: ['Apparel', 'Accessories'],
    leadTimeDays: 5,
    onTimeRate: 98,
    openOrders: 2,
    totalSpend: 27650,
    rating: 4.9,
    status: 'active',
  },
]

// type: 'in' | 'out' | 'adjust' | 'damage' | 'return' | 'transfer'
// `balance` is the on-hand figure quoted after the entry. The last three rows
// also carry their own `previous`/`next` pair and are appended out of date order
// — movementsService sorts the ledger by timestamp when it loads them.
export const movements = [
  {
    id: 1,
    ref: 'PO-117',
    type: 'in',
    sku: 'MRP-1015',
    product: 'Hisense Microwave Oven',
    quantity: 120,
    balance: 412,
    warehouse: 'Main Warehouse',
    user: 'Ada Kariuki',
    when: 'Today, 12:04 PM',
    note: 'Goods receipt, full quantity accepted',
  },
  {
    id: 2,
    ref: 'SO-2311',
    type: 'out',
    sku: 'MRP-1042',
    product: 'Kingskartel Kings-Kartel Stylish Round Neck T-Shirt Black & Brown',
    quantity: 14,
    balance: 228,
    warehouse: 'Location A-1',
    user: 'Naomi Achieng',
    when: 'Today, 11:26 AM',
    note: 'Counter sale, Sunrise Retail',
  },
  {
    id: 3,
    ref: 'ADJ-0442',
    type: 'adjust',
    sku: 'MRP-1031',
    product: 'Adorable and Beautiful Ladies Short Gown',
    quantity: 25,
    balance: 340,
    warehouse: 'Location A-1',
    user: 'Ada Kariuki',
    when: 'Today, 9:12 AM',
    note: 'Cycle count correction, found in bin 4',
  },
  {
    id: 4,
    ref: 'TR-0087',
    type: 'transfer',
    sku: 'MRP-1024',
    product: 'Huameisi Premium Wireless Bluetooth Headsets',
    quantity: 40,
    balance: 86,
    warehouse: 'Main Warehouse → Location A-1',
    user: 'Sam Ouma',
    when: 'Yesterday, 4:48 PM',
    note: 'Rebalance for retail display',
  },
  {
    id: 5,
    ref: 'SO-2308',
    type: 'out',
    sku: 'MRP-1038',
    product: 'Mateamoda Men Shoes Women Sneakers Couple Shoes',
    quantity: 22,
    balance: 64,
    warehouse: 'Location A-2',
    user: 'Naomi Achieng',
    when: 'Yesterday, 2:15 PM',
    note: 'Online order batch',
  },
  {
    id: 6,
    ref: 'PO-115',
    type: 'in',
    sku: 'MRP-1008',
    product: 'Adorable fitted gown for ladies',
    quantity: 90,
    balance: 156,
    warehouse: 'Location A-3',
    user: 'Ada Kariuki',
    when: 'Yesterday, 10:02 AM',
    note: 'Received 90 of 100, 10 backordered',
  },
  {
    id: 7,
    ref: 'ADJ-0441',
    type: 'adjust',
    sku: 'MRP-1012',
    product: '3 Pcs Gold Chain Bracelet Set for Women',
    quantity: -6,
    // Balance must agree with the catalog row, which holds 48 units (and with
    // deadStock below). A write-off of 6 therefore opened at 54, not 6.
    balance: 48,
    warehouse: 'Location C-1',
    user: 'Sam Ouma',
    when: 'Dec 09, 3:34 PM',
    note: 'Damaged in transit, written off',
  },
  {
    id: 8,
    ref: 'SO-2301',
    type: 'out',
    sku: 'MRP-0991',
    product: 'Zealot S32 Wireless Speaker',
    quantity: 18,
    balance: 73,
    warehouse: 'Main Warehouse',
    user: 'Naomi Achieng',
    when: 'Dec 09, 1:20 PM',
    note: 'Wholesale order, Vireo Retail',
  },
  {
    id: 9,
    ref: 'PO-113',
    type: 'in',
    sku: 'MRP-1019',
    product: 'Cooperate Business Men\'s Leather Luxury Wedding Office Formal Shoes',
    quantity: 45,
    balance: 9,
    warehouse: 'Location B-2',
    user: 'Ada Kariuki',
    when: 'Dec 08, 5:10 PM',
    note: 'Partial receipt, quality hold on 36 pairs',
  },
  {
    id: 11,
    ref: 'SO-2296',
    type: 'out',
    sku: 'MRP-1035',
    product: 'Men\'s Wrist Watch with Star Calendar',
    quantity: 8,
    balance: 12,
    warehouse: 'Location B-1',
    user: 'Naomi Achieng',
    when: 'Dec 07, 4:02 PM',
    note: 'Counter sale',
  },
  {
    id: 12,
    ref: 'ADJ-0440',
    type: 'adjust',
    sku: 'MRP-1001',
    product: 'Hisense 124L Double Door Refrigerator',
    quantity: -3,
    balance: 8,
    warehouse: 'Location C-2',
    user: 'Ada Kariuki',
    when: 'Dec 07, 9:30 AM',
    note: 'Shrinkage, annual count variance',
  },
  {
    id: 13,
    ref: 'RET-0061',
    type: 'return',
    sku: 'MRP-1024',
    product: 'Huameisi Premium Wireless Bluetooth Headsets',
    quantity: 6,
    previous: 80,
    next: 86,
    balance: 86,
    warehouse: 'Returns Bay',
    user: 'Naomi Achieng',
    when: 'Yesterday, 11:05 AM',
    note: 'Customer return, seals intact, returned to shelf',
  },
  {
    id: 14,
    ref: 'DMG-0110',
    type: 'damage',
    sku: 'MRP-1015',
    product: 'Hisense Microwave Oven',
    quantity: 18,
    previous: 310,
    next: 292,
    balance: 292,
    warehouse: 'Main Warehouse',
    user: 'Sam Ouma',
    when: 'Dec 06, 4:25 PM',
    note: 'Crushed cases in the inbound rack, scrapped',
  },
  {
    id: 15,
    ref: 'DMG-0109',
    type: 'damage',
    sku: 'MRP-1035',
    product: 'Men\'s Wrist Watch with Star Calendar',
    quantity: 4,
    previous: 24,
    next: 20,
    balance: 20,
    warehouse: 'Location B-1',
    user: 'Ada Kariuki',
    when: 'Dec 05, 2:40 PM',
    note: 'Mould on canvas, bin B-1 quarantine',
  },
]

// status: 'paid' | 'partial' | 'unpaid' | 'refunded'
const baseSales = [
  {
    id: 1,
    invoice: 'SO-2311',
    customer: 'Sunrise Retail',
    channel: 'Counter',
    items: 8,
    total: 412.6,
    balance: 0,
    date: 'Dec 10, 2026',
    status: 'paid',
    lines: [
      { name: 'Kingskartel Kings-Kartel Stylish Round Neck T-Shirt Black & Brown', sku: 'MRP-1042', qty: 2, price: 79.99 },
      { name: 'Adorable and Beautiful Ladies Short Gown', sku: 'MRP-1031', qty: 4, price: 18.0 },
      { name: 'Hisense Microwave Oven', sku: 'MRP-1015', qty: 2, price: 109.99 },
    ],
  },
  {
    id: 2,
    invoice: 'SO-2310',
    customer: 'Lakeview Boutique',
    channel: 'Wholesale',
    items: 26,
    total: 1840.0,
    balance: 620.0,
    date: 'Dec 10, 2026',
    status: 'partial',
    lines: [
      { name: 'Adorable fitted gown for ladies', sku: 'MRP-1008', qty: 14, price: 42.0 },
      { name: 'Mateamoda Men Shoes Women Sneakers Couple Shoes', sku: 'MRP-1038', qty: 12, price: 94.5 },
    ],
  },
  {
    id: 3,
    invoice: 'SO-2308',
    customer: 'Marcus Adeyemi',
    channel: 'Online',
    items: 3,
    total: 289.5,
    balance: 0,
    date: 'Dec 09, 2026',
    status: 'paid',
    lines: [
      { name: 'Mateamoda Men Shoes Women Sneakers Couple Shoes', sku: 'MRP-1038', qty: 1, price: 94.5 },
      { name: 'Huameisi Premium Wireless Bluetooth Headsets', sku: 'MRP-1024', qty: 2, price: 59.0 },
      { name: 'Men\'s Wrist Watch with Star Calendar', sku: 'MRP-1035', qty: 1, price: 49.9 },
    ],
  },
  {
    id: 4,
    invoice: 'SO-2305',
    customer: 'Zenith Sports Hub',
    channel: 'Wholesale',
    items: 40,
    total: 1396.0,
    balance: 1396.0,
    date: 'Dec 08, 2026',
    status: 'unpaid',
    lines: [],
  },
  {
    id: 5,
    invoice: 'SO-2301',
    customer: 'Vireo Retail',
    channel: 'Online',
    items: 18,
    total: 810.0,
    balance: 0,
    date: 'Dec 07, 2026',
    status: 'paid',
    lines: [{ name: 'Zealot S32 Wireless Speaker', sku: 'MRP-0991', qty: 18, price: 45.0 }],
  },
  {
    id: 6,
    invoice: 'SO-2296',
    customer: 'Aisha Bello',
    channel: 'Counter',
    items: 2,
    total: 168.9,
    balance: 0,
    date: 'Dec 06, 2026',
    status: 'refunded',
    lines: [
      { name: 'Cooperate Business Men\'s Leather Luxury Wedding Office Formal Shoes', sku: 'MRP-1019', qty: 1, price: 119.0 },
      { name: '3 Pcs Gold Chain Bracelet Set for Women', sku: 'MRP-1012', qty: 1, price: 4.5 },
    ],
  },
  {
    id: 7,
    invoice: 'SO-2290',
    customer: 'Highland Outfitters',
    channel: 'Wholesale',
    items: 55,
    total: 2745.0,
    balance: 900.0,
    date: 'Dec 05, 2026',
    status: 'partial',
    lines: [
      { name: 'Kingskartel Kings-Kartel Stylish Round Neck T-Shirt Black & Brown', sku: 'MRP-1042', qty: 25, price: 79.99 },
      { name: 'Adorable and Beautiful Ladies Short Gown', sku: 'MRP-1031', qty: 30, price: 18.0 },
    ],
  },
  {
    id: 8,
    invoice: 'SO-2287',
    customer: 'Tomas Rinkis',
    channel: 'Online',
    items: 4,
    total: 799.0,
    balance: 0,
    date: 'Dec 04, 2026',
    status: 'paid',
    lines: [
      { name: 'Binatone High Speed Blender & Grinder', sku: 'MRP-1027', qty: 2, price: 29.99 },
      { name: 'Hisense 124L Double Door Refrigerator', sku: 'MRP-1001', qty: 2, price: 350.0 },
    ],
  },
]

// Handcrafted orders are the most recent few; the generator below continues
// the same invoice numbering backwards in time.
const customerNames = [
  'Sunrise Retail',
  'Lakeview Boutique',
  'Zenith Sports Hub',
  'Vireo Retail',
  'Highland Outfitters',
  'Kestrel Outdoor',
  'Global Trail Stores',
  'Nadia Okoro',
  'Marcus Adeyemi',
  'Aisha Bello',
  'Tomas Rinkis',
  'Petra Novak',
]
const saleChannels = ['Counter', 'Online', 'Wholesale']

function generateOrders(count, startInvoice) {
  const random = seeded(770231)
  const rows = []
  let invoice = startInvoice
  let offset = 1

  while (rows.length < count && offset <= 185) {
    const weekday = new Date(CLOCK.getTime() - offset * DAY_MS).getDay()
    const volume = weekday === 0 ? 0 : weekday === 6 ? 1 : Math.floor(random() * 3)

    for (let i = 0; i < volume && rows.length < count; i += 1) {
      const lines = Array.from({ length: 1 + Math.floor(random() * 3) }, () => {
        const product = pick(products, random)
        return {
          name: product.name,
          sku: product.sku,
          qty: 1 + Math.floor(random() * 18),
          price: product.sellingPrice,
        }
      })
      const total = Number(lines.reduce((sum, line) => sum + line.qty * line.price, 0).toFixed(2))
      const roll = random()
      const status = roll > 0.94 ? 'refunded' : roll > 0.86 ? 'unpaid' : roll > 0.74 ? 'partial' : 'paid'

      rows.push({
        id: 2000 + rows.length,
        invoice: `SO-${invoice--}`,
        customer: pick(customerNames, random),
        channel: pick(saleChannels, random),
        items: lines.reduce((sum, line) => sum + line.qty, 0),
        total,
        balance: status === 'partial' ? Number((total * 0.4).toFixed(2)) : status === 'unpaid' ? total : 0,
        date: dateLabel(offset),
        status,
        lines,
      })
    }
    offset += 1
  }

  return rows
}

export const sales = [...baseSales, ...generateOrders(150, 2286)]

// status: 'draft' | 'ordered' | 'partial' | 'received' | 'cancelled'
const basePurchases = [
  {
    id: 1,
    po: 'PO-118',
    supplier: 'Northwind Supplies',
    items: 14,
    total: 8420.0,
    receivedQty: 0,
    ordered: 'Dec 09, 2026',
    expected: 'Dec 16, 2026',
    status: 'ordered',
    lines: [
      { name: 'Kingskartel Kings-Kartel Stylish Round Neck T-Shirt Black & Brown', sku: 'MRP-1042', qty: 60, cost: 34.5 },
      { name: 'Adorable fitted gown for ladies', sku: 'MRP-1008', qty: 40, cost: 14.6 },
      { name: 'Men\'s Wrist Watch with Star Calendar', sku: 'MRP-1035', qty: 20, cost: 18.75 },
    ],
  },
  {
    id: 2,
    po: 'PO-117',
    supplier: 'Terra Home Goods',
    items: 6,
    total: 8600.0,
    receivedQty: 120,
    ordered: 'Dec 05, 2026',
    expected: 'Dec 10, 2026',
    status: 'received',
    lines: [{ name: 'Hisense Microwave Oven', sku: 'MRP-1015', qty: 120, cost: 62.0 },
      { name: 'Binatone High Speed Blender & Grinder', sku: 'MRP-1027', qty: 72, cost: 12.4 }],
  },
  {
    id: 3,
    po: 'PO-116',
    supplier: 'Vireo Electronics Ltd',
    items: 3,
    total: 3960.0,
    receivedQty: 40,
    ordered: 'Dec 03, 2026',
    expected: 'Dec 17, 2026',
    status: 'partial',
    lines: [
      { name: 'Huameisi Premium Wireless Bluetooth Headsets', sku: 'MRP-1024', qty: 120, cost: 22.0 },
      { name: 'Zealot S32 Wireless Speaker', sku: 'MRP-0991', qty: 40, cost: 16.0 },
    ],
  },
  {
    id: 4,
    po: 'PO-115',
    supplier: 'Rift Valley Fabrics',
    items: 2,
    total: 1314.0,
    receivedQty: 90,
    ordered: 'Nov 28, 2026',
    expected: 'Dec 08, 2026',
    status: 'received',
    lines: [{ name: 'Adorable fitted gown for ladies', sku: 'MRP-1008', qty: 90, cost: 14.6 }],
  },
  {
    id: 5,
    po: 'PO-114',
    supplier: 'Coastline Footwear Co',
    items: 4,
    total: 5835.0,
    receivedQty: 0,
    ordered: 'Nov 25, 2026',
    expected: 'Dec 12, 2026',
    status: 'ordered',
    lines: [
      { name: 'Mateamoda Men Shoes Women Sneakers Couple Shoes', sku: 'MRP-1038', qty: 80, cost: 41.0 },
      { name: 'Cooperate Business Men\'s Leather Luxury Wedding Office Formal Shoes', sku: 'MRP-1019', qty: 25, cost: 38.9 },
      { name: 'Mateamoda Men Shoes Women Sneakers Couple Shoes', sku: 'MRP-1038', qty: 20, cost: 41.0 },
    ],
  },
  {
    id: 6,
    po: 'PO-113',
    supplier: 'Sahara Textiles',
    items: 5,
    total: 2214.0,
    receivedQty: 45,
    ordered: 'Nov 20, 2026',
    expected: 'Dec 08, 2026',
    status: 'partial',
    lines: [{ name: 'Cooperate Business Men\'s Leather Luxury Wedding Office Formal Shoes', sku: 'MRP-1019', qty: 45, cost: 38.9 }],
  },
  {
    id: 7,
    po: 'PO-112',
    supplier: 'Northwind Supplies',
    items: 3,
    total: 400.0,
    receivedQty: 0,
    ordered: '—',
    expected: '—',
    status: 'draft',
    lines: [{ name: '3 Pcs Gold Chain Bracelet Set for Women', sku: 'MRP-1012', qty: 120, cost: 3.0 }],
  },
  {
    id: 8,
    po: 'PO-111',
    supplier: 'Terra Home Goods',
    items: 2,
    total: 648.0,
    receivedQty: 0,
    ordered: 'Nov 14, 2026',
    expected: 'Nov 28, 2026',
    status: 'cancelled',
    lines: [{ name: 'Hisense 124L Double Door Refrigerator', sku: 'MRP-1001', qty: 120, cost: 5.4 }],
  },
]

// Purchase orders arrive roughly every few days over the same six-month window.
const purchaseStatuses = ['received', 'received', 'partial', 'ordered', 'draft', 'cancelled']

function generatePurchases(count, startPo) {
  const random = seeded(90210)
  const rows = []
  let po = startPo
  let offset = 4

  while (rows.length < count && offset <= 190) {
    // A PO goes to one supplier, so its lines stay inside the categories that
    // supplier actually stocks — the low-stock card reads the supplier back out.
    const supplier = pick(suppliers, random)
    const stocked = products.filter((product) => supplier.categories.includes(product.category))
    const pool = stocked.length ? stocked : products
    const lines = Array.from({ length: 1 + Math.floor(random() * 3) }, () => {
      const product = pick(pool, random)
      return {
        name: product.name,
        sku: product.sku,
        qty: 20 + Math.floor(random() * 10) * 10,
        cost: product.costPrice,
      }
    })
    const orderedUnits = lines.reduce((sum, line) => sum + line.qty, 0)
    const status = pick(purchaseStatuses, random)
    const receivedQty =
      status === 'received' ? orderedUnits : status === 'partial' ? Math.floor(orderedUnits / 2) : 0

    rows.push({
      id: 3000 + rows.length,
      po: `PO-${po--}`,
      supplier: supplier.name,
      items: lines.length,
      total: Number(lines.reduce((sum, line) => sum + line.qty * line.cost, 0).toFixed(2)),
      receivedQty,
      ordered: dateLabel(offset),
      expected: dateLabel(Math.max(0, offset - 11)),
      status,
      lines,
    })
    offset += 3 + Math.floor(random() * 4)
  }

  return rows
}

export const purchases = [...basePurchases, ...generatePurchases(42, 110)]

// ---- Reports -------------------------------------------------------------

export const valuationByCategory = [
  { name: 'Apparel', value: 168420 },
  { name: 'Footwear', value: 106125 },
  { name: 'Electronics', value: 96480 },
  { name: 'Home & Kitchen', value: 74210 },
  { name: 'Accessories', value: 26340 },
]

export const revenueTrend = [
  { month: 'Jul', revenue: 28400, cost: 17120 },
  { month: 'Aug', revenue: 31900, cost: 18740 },
  { month: 'Sep', revenue: 30250, cost: 18260 },
  { month: 'Oct', revenue: 36780, cost: 21420 },
  { month: 'Nov', revenue: 41260, cost: 23980 },
  { month: 'Dec', revenue: 46910, cost: 26340 },
]

export const deadStock = [
  { sku: 'MRP-1012', name: '3 Pcs Gold Chain Bracelet Set for Women', category: 'Accessories', quantity: 48, lastSold: 'Sep 14, 2026', value: 144.0, daysIdle: 88 },
  { sku: 'MRP-1001', name: 'Hisense 124L Double Door Refrigerator', category: 'Home & Kitchen', quantity: 8, lastSold: 'Oct 08, 2026', value: 1600, daysIdle: 64 },
  { sku: 'MRP-1035', name: 'Men\'s Wrist Watch with Star Calendar', category: 'Accessories', quantity: 12, lastSold: 'Nov 02, 2026', value: 225.0, daysIdle: 39 },
]

export const reorderSuggestions = [
  { sku: 'MRP-1019', name: 'Cooperate Business Men\'s Leather Luxury Wedding Office Formal Shoes', quantity: 9, reorderPoint: 15, suggested: 40, supplier: 'Coastline Footwear Co' },
  { sku: 'MRP-1035', name: 'Men\'s Wrist Watch with Star Calendar', quantity: 12, reorderPoint: 20, suggested: 50, supplier: 'Northwind Supplies' },
  { sku: 'MRP-1001', name: 'Hisense 124L Double Door Refrigerator', quantity: 8, reorderPoint: 10, suggested: 60, supplier: 'Terra Home Goods' },
  { sku: 'MRP-1027', name: 'Binatone High Speed Blender & Grinder', quantity: 5, reorderPoint: 25, suggested: 75, supplier: 'Terra Home Goods' },
]

// ---- Settings ------------------------------------------------------------

/**
 * The workspace record `settingsService` starts from. The name matches the
 * business every other demo record is scoped to, because documents already print
 * it — a profile that disagreed with `currentUser.business.name` would mean two
 * names on one invoice.
 *
 * `currency`, `timeZone` and `language` are deliberately empty: nobody has
 * chosen them yet in this demo, so the app reads its system default and says so
 * until the Settings page stores a preference.
 */
export const businessProfile = {
  id: 'biz_ada_retail_01',
  name: 'Ada Retail Group',
  legalId: 'ARD-0118724',
  industry: 'Retail & eCommerce',
  email: 'operations@adaretail.co.ke',
  phone: '+254 712 330 118',
  website: 'adaretail.co.ke',
  address: 'Unit 7, Mavuko Road, Industrial Area, Nairobi, Kenya',
  plan: 'standard',
  currency: null,
  timeZone: null,
  language: null,
  dateFormat: 'll',
  logo: null,
}

/** The signed-in person's own details, on top of the display fields above. */
export const accountProfile = {
  name: 'Ada Kariuki',
  email: 'ada@warevo.app',
  phone: '+254 712 330 118',
  title: 'Operations lead',
}

export const warehouses = [
  { id: 1, name: 'Main Warehouse', code: 'WH-01', location: 'Nairobi Industrial Area', items: 486, capacity: 72, status: 'active' },
  { id: 2, name: 'Location A', code: 'WH-A', location: 'Westlands Distribution Hub', items: 312, capacity: 58, status: 'active' },
  { id: 3, name: 'Location B', code: 'WH-B', location: 'Mombasa Port Store', items: 224, capacity: 81, status: 'active' },
  { id: 4, name: 'Location C', code: 'WH-C', location: 'Kisumu Overflow', items: 126, capacity: 34, status: 'active' },
  { id: 5, name: 'Returns Bay', code: 'WH-RT', location: 'Nairobi Industrial Area', items: 41, capacity: 12, status: 'inactive' },
]

export const teamMembers = [
  { id: 1, name: 'Ada Kariuki', email: 'ada@warevo.app', role: 'Inventory Manager', status: 'active', lastActive: 'Just now', initials: 'AK' },
  { id: 2, name: 'Sam Ouma', email: 'sam@warevo.app', role: 'Warehouse Staff', status: 'active', lastActive: '18 min ago', initials: 'SO' },
  { id: 3, name: 'Naomi Achieng', email: 'naomi@warevo.app', role: 'Sales Clerk', status: 'active', lastActive: '1 hour ago', initials: 'NA' },
  { id: 4, name: 'Brian Mutiso', email: 'brian@warevo.app', role: 'Admin', status: 'invited', lastActive: '—', initials: 'BM' },
  { id: 5, name: 'Chloe Dlamini', email: 'chloe@warevo.app', role: 'Viewer', status: 'suspended', lastActive: 'Dec 02, 2026', initials: 'CD' },
]

export const activityLog = [
  { id: 1, actor: 'Ada Kariuki', action: 'updated product MRP-1042', target: 'Kingskartel Kings-Kartel Stylish Round Neck T-Shirt Black & Brown', when: 'Today, 1:00 PM' },
  { id: 2, actor: 'Sam Ouma', action: 'approved purchase order', target: 'PO-117', when: 'Today, 12:04 PM' },
  { id: 3, actor: 'Naomi Achieng', action: 'completed sale', target: 'SO-2311', when: 'Today, 11:26 AM' },
  { id: 4, actor: 'Ada Kariuki', action: 'invited team member', target: 'brian@warevo.app', when: 'Yesterday, 3:12 PM' },
  { id: 5, actor: 'System', action: 'ran nightly valuation snapshot', target: 'Dec 10, 2026', when: 'Yesterday, 12:00 AM' },
]

// ---- Help & Support ------------------------------------------------------

export const helpTopics = [
  { id: 1, icon: 'package', title: 'Managing products', body: 'Create SKUs, variants, units and pricing templates.', articles: 14 },
  { id: 2, icon: 'arrow-left-right', title: 'Stock movements', body: 'Receipts, issues, transfers and cycle-count adjustments.', articles: 9 },
  { id: 3, icon: 'shopping-cart', title: 'Purchase orders', body: 'Draft, approve, receive and reconcile supplier orders.', articles: 11 },
  { id: 4, icon: 'receipt-text', title: 'Sales & invoicing', body: 'Record sales, track payment state and refunds.', articles: 8 },
  { id: 5, icon: 'truck', title: 'Suppliers', body: 'Onboard suppliers, lead times and performance scoring.', articles: 6 },
  { id: 6, icon: 'users', title: 'Roles & permissions', body: 'Admin, manager, staff and viewer capability matrix.', articles: 7 },
]

export const faqs = [
  {
    id: 1,
    question: 'How does WAREVO decide that an item is low stock?',
    answer:
      'Each product carries a reorder point. When on-hand quantity falls to or below that threshold the item is tagged Low Stock, and once it reaches zero it becomes Out of Stock. Both states raise a notification for roles subscribed to stock alerts.',
  },
  {
    id: 2,
    question: 'Can I move stock between locations?',
    answer:
      'Yes. A transfer creates a paired movement record, an issue at the source location and a receipt at the destination, so the ledger always balances. Transfers appear in Stock Movements with type “Transfer”.',
  },
  {
    id: 3,
    question: 'What happens when a purchase order arrives partially?',
    answer:
      'Receive the quantity that actually arrived. The order stays in “Partially Received” and the remaining balance keeps showing against expected stock, so you are never over-promising availability.',
  },
  {
    id: 4,
    question: 'How is inventory valuation calculated?',
    answer:
      'Valuation multiplies on-hand quantity by the recorded cost price for every SKU, grouped by category or location. Reports use a nightly snapshot so historical figures do not shift when costs change.',
  },
  {
    id: 5,
    question: 'Do adjustments change the movement history?',
    answer:
      'No. Adjustments are appended as their own movement type with a reason and the acting user, leaving the original receipt or sale records untouched for a full audit trail.',
  },
]

export const shortcuts = [
  { keys: ['/'], description: 'Focus the global search field' },
  { keys: ['G', 'then', 'D'], description: 'Go to Dashboard' },
  { keys: ['G', 'then', 'P'], description: 'Go to Products' },
  { keys: ['G', 'then', 'M'], description: 'Go to Stock Movements' },
  { keys: ['Ctrl', 'K'], description: 'Open the command palette' },
  { keys: ['Esc'], description: 'Close a dialog or dropdown' },
]
