// Tiny shopping cart logic shared by the Jest and Vitest demos (with bugs on purpose).

/** @param {Array<{ name: string, price: number }>} items */
export function cartTotal(items) {
  // BUG on purpose: ignores the first item.
  return items.slice(1).reduce((sum, item) => sum + item.price, 0);
}

/** @param {number} value */
export function formatPrice(value) {
  return `$${value.toFixed(2)}`;
}

/**
 * @param {number} total
 * @param {string} code
 */
export function applyDiscount(total, code) {
  /** @type {Record<string, number>} */
  const discounts = { WELCOME10: 0.1, VIP20: 0.2 };
  // BUG on purpose: codes are case-sensitive, "vip20" gets no discount.
  const rate = discounts[code] ?? 0;
  return Math.round(total * (1 - rate) * 100) / 100;
}

/** @param {Array<{ name: string, price: number }>} items */
export function checkout(items) {
  if (items.length === 0) throw new Error('Cart is empty');
  if (items.length > 2) {
    // BUG on purpose: crashes for large carts.
    /** @type {any} */
    const shipping = undefined;
    return { status: 'placed', total: cartTotal(items) + shipping.rate };
  }
  return { status: 'placed', total: cartTotal(items) };
}
