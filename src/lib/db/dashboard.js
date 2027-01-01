import { query } from './index';
import { listOrders } from './orders';
import { getStatusColor, getStatusLabel } from '../orderStatus';

const LOCAL_TODAY = "date_trunc('day', NOW() AT TIME ZONE 'America/Mexico_City')";
const LOCAL = (column) => `(${column} AT TIME ZONE 'America/Mexico_City')`;
const LOW_STOCK = 3;

/** Sales are the slices already charged to the buyer (captured), from every seller. */
export async function getDashboard() {
  const [sales, users, stock, trend, topCards, lowStock, locations, recent] = await Promise.all([
    query(
      `SELECT
         COALESCE(SUM(total) FILTER (WHERE day >= today), 0) AS revenue_today,
         COUNT(DISTINCT order_id) FILTER (WHERE day >= today) AS orders_today,
         COALESCE(SUM(total) FILTER (WHERE day >= today - INTERVAL '6 days'), 0) AS revenue_week,
         COUNT(DISTINCT order_id) FILTER (WHERE day >= today - INTERVAL '6 days') AS orders_week,
         COALESCE(SUM(total), 0) AS revenue_month,
         COUNT(DISTINCT order_id) AS orders_month
       FROM (
         SELECT total, order_id, ${LOCAL('captured_at')} AS day, ${LOCAL_TODAY} AS today
         FROM order_slices WHERE status = 'captured'
       ) s WHERE day >= today - INTERVAL '29 days'`
    ),
    query(
      `SELECT COUNT(*) AS new_users_month,
              COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days') AS new_users_week
       FROM users WHERE created_at >= NOW() - INTERVAL '30 days'`
    ),
    query(
      `SELECT COUNT(*) FILTER (WHERE available BETWEEN 1 AND ${LOW_STOCK}) AS low_stock_products,
              COUNT(*) FILTER (WHERE available <= 0) AS out_of_stock_products
       FROM (SELECT stock_quantity - reserved_quantity AS available FROM offers WHERE is_active) o`
    ),
    query(
      `SELECT to_char(${LOCAL('captured_at')}, 'YYYY-MM-DD"T"12:00:00') AS date,
              SUM(total) AS revenue, COUNT(DISTINCT order_id) AS orders
       FROM order_slices
       WHERE status = 'captured' AND ${LOCAL('captured_at')} >= ${LOCAL_TODAY} - INTERVAL '29 days'
       GROUP BY 1 ORDER BY 1`
    ),
    query(
      `SELECT c.id, c.slug, c.name, c.image_url, c.tcg_category_name AS category_name,
              c.tcg_group_name AS brand_name, SUM(oi.quantity) AS total_sold,
              SUM(oi.line_total) AS total_revenue, MIN(oi.unit_price) AS price,
              (SELECT COALESCE(SUM(stock_quantity - reserved_quantity), 0)
               FROM offers WHERE card_id = c.id AND is_active) AS stock_quantity
       FROM order_items oi
       JOIN order_slices os ON os.id = oi.slice_id AND os.status = 'captured'
       JOIN cards c ON c.id = oi.card_id
       GROUP BY c.id ORDER BY total_sold DESC, c.name LIMIT 10`
    ),
    query(
      `SELECT o.id, c.slug, c.name AS product_name, c.image_url, c.tcg_product_id AS sku, o.price,
              o.stock_quantity - o.reserved_quantity AS current_stock, o.updated_at AS created_at,
              CASE WHEN o.stock_quantity <= o.reserved_quantity THEN 'out_of_stock' ELSE 'low_stock' END AS alert_type
       FROM offers o JOIN cards c ON c.id = o.card_id
       WHERE o.is_active AND o.stock_quantity - o.reserved_quantity <= ${LOW_STOCK}
       ORDER BY current_stock, o.updated_at DESC LIMIT 20`
    ),
    query(
      `SELECT COALESCE(o.shipping_address->>'city', 'Sin especificar') AS city,
              COALESCE(o.shipping_address->>'state', 'Sin especificar') AS state,
              COUNT(DISTINCT o.id) AS order_count, SUM(os.total) AS total_revenue
       FROM order_slices os JOIN orders o ON o.id = os.order_id
       WHERE os.status = 'captured'
       GROUP BY 1, 2 ORDER BY total_revenue DESC LIMIT 20`
    ),
    listOrders({ limit: 10 })
  ]);

  return {
    stats: { ...sales.rows[0], ...users.rows[0], ...stock.rows[0] },
    revenueTrends: trend.rows,
    topProducts: topCards.rows,
    stockAlerts: lowStock.rows,
    salesByLocation: locations.rows,
    recentOrders: recent.orders.map((order) => ({
      ...order,
      status_name: getStatusLabel(order.status_name),
      status_color: getStatusColor(order.status_name)
    }))
  };
}
