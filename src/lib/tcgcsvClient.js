/**
 * TCGplayer catalog and prices, published once a day by tcgcsv.com.
 * Its rules: a custom User-Agent, a pause between requests and one sync per build.
 * @see https://tcgcsv.com/docs
 */
const TCG_CSV_BASE = 'https://tcgcsv.com';
const DEFAULT_UA = 'Dingerbites/1.0 (https://dingerbites.com)';
const PAUSE_MS = 100;
const TIMEOUT_MS = 20000;

export class TcgcsvError extends Error {
  constructor(message, status = null) {
    super(message);
    this.name = 'TcgcsvError';
    this.status = status;
    // The whole service is refusing or down: asking for the next set would not help.
    this.isBlocking = status === 401 || status === 403 || status === 429 || status >= 500;
  }
}

let lastRequestAt = 0;

async function request(path) {
  const wait = lastRequestAt + PAUSE_MS - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequestAt = Date.now();
  let response;
  try {
    response = await fetch(`${TCG_CSV_BASE}${path}`, {
      headers: { 'User-Agent': process.env.TCGCSV_USER_AGENT || DEFAULT_UA },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
  } catch (error) {
    throw new TcgcsvError(`tcgcsv did not answer: ${error.message}`, 503);
  }
  if (!response.ok) throw new TcgcsvError(`tcgcsv answered ${response.status} to ${path}`, response.status);
  return response;
}

async function requestList(path) {
  const body = await (await request(path)).json();
  if (body?.success !== true || !Array.isArray(body.results)) {
    throw new TcgcsvError(`tcgcsv sent an unexpected answer to ${path}`);
  }
  return body.results;
}

/** Date of the latest build. */
export async function fetchLastBuild() {
  const text = (await (await request('/last-updated.txt')).text()).trim();
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) throw new TcgcsvError('tcgcsv sent an unreadable build date');
  return date;
}

export const fetchGames = () => requestList('/tcgplayer/categories');
export const fetchSets = (categoryId) => requestList(`/tcgplayer/${categoryId}/groups`);
export const fetchProducts = (categoryId, groupId) => requestList(`/tcgplayer/${categoryId}/${groupId}/products`);
export const fetchPrices = (categoryId, groupId) => requestList(`/tcgplayer/${categoryId}/${groupId}/prices`);
