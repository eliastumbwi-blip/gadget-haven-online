// One taxonomy for category links, counts, grids and menu previews.
// Match whole category labels, not substrings (e.g. "Headphones" is not "Phones").
const GROUPS = [
  ['Smartphones', 'smartphone', 'smartphones', 'phone', 'phones', 'mobile phone', 'mobile phones', 'cell phone', 'cell phones'],
  ['Laptops & Computers', 'laptops', 'laptop', 'computers', 'computer', 'desktop', 'desktops', 'laptops and computers', 'computers and laptops', 'laptop and computer'],
  ['Gaming', 'gaming', 'games', 'game console', 'game consoles', 'console', 'consoles', 'gaming consoles'],
  ['Accessories', 'accessories', 'accessory', 'phone accessories', 'mobile accessories', 'computer accessories'],
  ['Audio', 'audio', 'headphone', 'headphones', 'earbud', 'earbuds', 'speaker', 'speakers', 'audio and headphones', 'headsets', 'headset'],
  ['Smart TVs', 'smart tv', 'smart tvs', 'tv', 'tvs', 'television', 'televisions'],
  ['Smart Home', 'smart-home', 'smart home', 'home automation'],
  ['Cameras', 'camera', 'cameras', 'photography'],
  ['Tablets', 'tablet', 'tablets'],
  ['Monitors', 'monitor', 'monitors', 'computer monitor', 'computer monitors'],
  ['Networking', 'network', 'networking', 'router', 'routers', 'wifi routers'],
  ['Wearables', 'wearable', 'wearables', 'smartwatch', 'smartwatches', 'smart watch', 'smart watches', 'fitness trackers'],
  ['Storage', 'storage', 'ssd', 'ssds', 'flash drive', 'flash drives', 'memory cards'],
  ['Power & Charging', 'power', 'charging', 'power and charging', 'chargers', 'charger', 'power banks', 'power bank', 'power and cables'],
  ['Electronics', 'electronics', 'electronic'],
  ['Home & Garden', 'home and garden'],
];

const normalize = (value?: string | null) =>
  (value ?? '').trim().toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();

const labels = new Map<string, string>();
for (const [label, ...aliases] of GROUPS) {
  for (const alias of [label, ...aliases]) labels.set(normalize(alias), label);
}

export const categoryLabel = (value?: string | null) => labels.get(normalize(value)) ?? (value ?? '').trim();
export const categoryKey = (value?: string | null) => normalize(categoryLabel(value));
export const matchesCategory = (actual?: string | null, wanted?: string | null) =>
  Boolean(categoryKey(actual)) && categoryKey(actual) === categoryKey(wanted);
export const matchesBrand = (actual?: string | null, wanted?: string | null) =>
  !wanted || normalize(actual) === normalize(wanted);

// Admin forms can assign every storefront category, while retaining legacy labels
// so saved products remain editable without an automatic database migration.
export const PRODUCT_CATEGORIES = [...GROUPS.map(([label]) => label), 'Laptops', 'Headphones', 'Smart Watches'];

const TYPE_TERMS: Record<string, string[]> = {
  gaming: ['gaming', 'gamer', 'gaming laptop', 'gaming headset'],
  desktops: ['desktop', 'desktops', 'all in one', 'workstation'],
  wireless: ['wireless', 'bluetooth', 'true wireless', 'tws'],
  'wireless earbuds': ['wireless', 'bluetooth', 'true wireless', 'tws'],
  'gaming headsets': ['gaming', 'gamer'],
  'studio headphones': ['studio', 'monitoring'],
  studio: ['studio', 'monitoring'],
  speakers: ['speaker', 'speakers', 'soundbar', 'sound bar'],
  consoles: ['console', 'consoles', 'playstation 5', 'ps5', 'xbox series', 'nintendo switch'],
  games: ['game', 'games', 'video game'],
  accessories: ['accessory', 'accessories', 'controller', 'controllers', 'joystick', 'headset', 'gaming mouse', 'gaming keyboard'],
  dslr: ['dslr'],
  action: ['action cam', 'action camera', 'gopro'],
  lenses: ['lens', 'lenses'],
  security: ['security', 'surveillance', 'doorbell', 'cctv'],
  lighting: ['light', 'lighting', 'bulb', 'led strip'],
  appliances: ['appliance', 'appliances', 'smart plug', 'smart vacuum'],
  'power banks': ['power bank', 'powerbank', 'portable charger'],
  chargers: ['charger', 'chargers', 'charging adapter', 'wall adapter'],
  cables: ['cable', 'cables', 'charging lead'],
  tv: ['tv', 'tvs', 'television'],
  tablets: ['tablet', 'tablets', 'ipad'],
};

type RouteProduct = { category?: string | null; brand?: string | null; name?: string; tags?: string[] | null };

export const matchesProductRoute = (
  product: RouteProduct,
  category?: string | null,
  brand?: string | null,
  type?: string | null,
) => {
  if (category && !matchesCategory(product.category, category)) return false;
  if (!matchesBrand(product.brand, brand)) return false;
  if (!type) return true;
  const key = normalize(type);
  const terms = TYPE_TERMS[key] ?? [key];
  const fields = [product.name ?? '', ...(product.tags ?? [])].map(value => ' ' + normalize(value) + ' ');
  const containsAny = (words: string[]) => words.some(term => fields.some(field => field.includes(' ' + normalize(term) + ' ')));
  if (key === 'wireless earbuds' && !containsAny(['earbud', 'earbuds', 'earphones', 'airpods', 'buds', 'tws'])) return false;
  if (key === 'gaming headsets' && !containsAny(['headset', 'headsets', 'headphones'])) return false;
  if (key === 'studio headphones' && !containsAny(['headphone', 'headphones', 'headset'])) return false;
  return containsAny(terms);
};
