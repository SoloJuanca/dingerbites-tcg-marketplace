/** One line with the address saved in an order, or null when there is none. */
export function formatShippingAddress(address) {
  if (!address) return null;
  const parts = [address.street, address.city, address.state, address.postal_code, address.country]
    .map((part) => String(part ?? '').trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : null;
}
