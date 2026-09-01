export async function syncProductToTypesenseSafe() {
  return { skipped: true, reason: 'typesense_removed' };
}

export async function indexProductToTypesense() {
  return { skipped: true, reason: 'typesense_removed' };
}

export async function deleteProductFromTypesense() {
  return { skipped: true, reason: 'typesense_removed' };
}

export async function syncOrderProductsToTypesense() {
  return { skipped: true, reason: 'typesense_removed' };
}

export async function loadTaxonomyLookups() {
  return null;
}
