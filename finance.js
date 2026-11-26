import Decimal from 'decimal.js'
import { rates } from './public/calculations.js'

export const money = value => new Decimal(value).toFixed(2)
const round = value => value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP)

export function position(row) {
  const cost = new Decimal(row.prix_achat).times(row.quantite).times(1 + rates.buy)
  const market = row.prix_actuel ?? row.prix_achat
  const beforeTax = new Decimal(market).times(row.quantite).times(1 - rates.sell).minus(cost)
  const net = beforeTax.minus(Decimal.max(beforeTax, 0).times(rates.tax))
  return { ...row, market, cost, net, returns: net.div(cost).times(100) }
}

export function saleGains(sale) {
  const cost = new Decimal(sale.prix_achat).times(sale.quantite)
  return {
    gain_brut: new Decimal(sale.prix_execute).times(sale.quantite).minus(cost),
    gain_net: new Decimal(sale.montant_net).minus(cost).minus(sale.frais_achat)
  }
}

export function estimate(sale) {
  const cost = new Decimal(sale.prix_achat).times(sale.quantite)
  const gross = new Decimal(sale.prix_execute).times(sale.quantite)
  const fees = round(cost.times(rates.buy))
  const commissions = round(gross.times(rates.sell))
  const broker = round(commissions.times(5).div(8))
  const exchange = round(commissions.div(8))
  const tax = round(Decimal.max(gross.minus(commissions).minus(cost).minus(fees), 0).times(rates.tax))
  const result = {
    ...sale,
    montant_net: gross.minus(commissions).minus(tax),
    tpcvm: tax,
    courtage: broker,
    bourse: exchange,
    reglement_livraison: commissions.minus(broker).minus(exchange),
    frais_achat: fees
  }
  return { ...result, ...saleGains(result) }
}
