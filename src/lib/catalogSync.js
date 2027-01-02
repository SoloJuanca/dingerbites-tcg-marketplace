import * as catalog from './db/catalog';
import { markWeekComplete } from './db/priceHistory';
import { refreshExchangeRate } from './exchangeRate';
import { TcgcsvError, fetchGames, fetchLastBuild, fetchPrices, fetchProducts, fetchSets } from './tcgcsvClient';

async function syncSet(set, version) {
  const prices = await fetchPrices(set.category_id, set.group_id);
  if (prices.length === 0 && (await catalog.setHasPrices(set.group_id))) {
    throw new TcgcsvError('tcgcsv sent a set that had prices without any');
  }
  const needsProducts =
    set.needs_products || (await catalog.hasUnknownProducts(prices.map((price) => price.productId)));
  const products = needsProducts ? await fetchProducts(set.category_id, set.group_id) : null;
  await catalog.saveSet(set, { products, prices, version });
}

/**
 * Brings the catalog to the latest tcgcsv build, one set at a time, until done or out of time.
 * It continues where the last run stopped, and does nothing when the build is already imported.
 */
export async function runCatalogSync({ budgetMs }) {
  const deadline = Date.now() + budgetMs;
  const result = { updated_sets: 0, failed_sets: 0, is_finished: false, exchange_rate_error: null };

  try {
    await refreshExchangeRate();
  } catch (error) {
    console.error('Exchange rate not updated:', error);
    result.exchange_rate_error = error.message;
  }

  const version = await fetchLastBuild();
  const gamesToRefresh = await catalog.listGamesWithOldSets(version);
  if (gamesToRefresh.length > 0) await catalog.saveGames(await fetchGames());
  await catalog.saveBuild(version);
  for (const categoryId of gamesToRefresh) {
    await catalog.saveSets(categoryId, await fetchSets(categoryId), version);
  }

  while (Date.now() < deadline) {
    const set = await catalog.claimSet(version);
    if (!set) {
      result.is_finished = true;
      await markWeekComplete(version);
      await catalog.markSyncFinished();
      break;
    }
    try {
      await syncSet(set, version);
      result.updated_sets += 1;
    } catch (error) {
      if (error.isBlocking) {
        await catalog.releaseSet(set.group_id);
        throw error;
      }
      console.error(`Set ${set.group_id} not updated:`, error);
      await catalog.releaseSet(set.group_id, error.message);
      result.failed_sets += 1;
    }
  }
  return result;
}
