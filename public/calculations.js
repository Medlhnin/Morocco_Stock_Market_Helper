export const rates = { buy: 0.0099, sell: 0.01, tax: 0.15 }

export function target(price, quantity, gain) {
  const cost = quantity * price * (1 + rates.buy)
  const goal = cost + gain
  const gross = (goal - cost * rates.tax) / ((1 - rates.sell) * (1 - rates.tax))
  return [cost, goal, gross, gross / quantity, cost ? gain / cost * 100 : 0]
}

export function current(price, quantity, market) {
  const cost = quantity * price * (1 + rates.buy)
  const gross = quantity * market
  const proceeds = gross * (1 - rates.sell)
  const gain = proceeds - cost
  // Preserve the standalone Streamlit calculator's treatment of losses.
  const net = gain * (1 - rates.tax)
  return [gross, proceeds, gain, net, cost ? net / cost * 100 : 0]
}

export function compound(capital, rate, years) {
  return rate > -1 ? capital * (1 + rate) ** years : NaN
}

export function duration(initial, final, rate) {
  return initial > 0 && final > 0 && rate > -1 && rate !== 0
    ? Math.log(final / initial) / Math.log1p(rate)
    : NaN
}
