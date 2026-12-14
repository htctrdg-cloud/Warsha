import { Product } from '../types';
import { DEFAULT_SPARE_PARTS } from './repairCatalog';

export function createPreloadedSpareParts(): Product[] {
  const baseline = '1970-01-01T00:00:00.000Z';
  return DEFAULT_SPARE_PARTS.map((item, idx) => ({
    id: `spare_${idx + 1}`,
    name: item.name,
    unit: item.unit,
    note: item.group,
    costPrice: null,
    sellingPrice: null,
    stock: null,
    inventoryCategory: 'spare_part',
    isCustom: false,
    updatedAt: baseline,
  }));
}

export function createPreloadedProducts(): Product[] {
  return createPreloadedSpareParts();
}

export function mergeMissingSpareParts(
  existingProducts: Product[],
  deletedIds: string[] = []
): { products: Product[]; added: Product[] } {
  const existingIdSet = new Set(existingProducts.map((p) => p.id));
  const deletedSet = new Set(deletedIds);
  const defaultSpares = createPreloadedSpareParts();
  const added = defaultSpares.filter(
    (sp) => !existingIdSet.has(sp.id) && !deletedSet.has(sp.id)
  );
  if (added.length === 0) {
    return { products: existingProducts, added: [] };
  }
  return {
    products: [...existingProducts, ...added],
    added,
  };
}
