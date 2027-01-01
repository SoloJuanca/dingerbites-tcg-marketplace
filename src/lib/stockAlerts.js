import { getAvailableStock, listStockAlertSubscribers } from './db/savedCards';
import { createNotification } from './db/notifications';
import { sendBackInStockNotification } from './emailService';

/**
 * Tells the people waiting for a card that it is for sale again. Call it after changing an
 * offer, with the stock the card had before (see getAvailableStock).
 */
export async function notifyIfRestocked(card, previousStock) {
  if (previousStock > 0 || (await getAvailableStock(card.id)) <= 0) return 0;

  const subscribers = await listStockAlertSubscribers(card.id);
  for (const user of subscribers) {
    try {
      await createNotification({
        userId: user.id,
        type: 'back_in_stock',
        title: 'De nuevo disponible',
        message: `${card.name} ya tiene ofertas.`,
        link: `/cards/${card.slug}`,
        metadata: { card_id: card.id }
      });
      const result = await sendBackInStockNotification({
        email: user.email,
        name: user.first_name,
        product: { id: card.id, slug: card.slug, name: card.name, image: card.image_url || '', price: null }
      });
      if (!result?.success) console.error('Back-in-stock email failed:', user.id, result?.error);
    } catch (error) {
      console.error('Back-in-stock notification failed:', user.id, error);
    }
  }
  return subscribers.length;
}
