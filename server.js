import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import express from 'express'
import session from 'express-session'
import { rateLimit } from 'express-rate-limit'
import pg from 'pg'
import Decimal from 'decimal.js'
import { estimate, money, position, saleGains } from './finance.js'
import { createClient } from 'redis'
import { RedisStore } from 'connect-redis'

const app = express()
const redisClient = createClient({
  url: process.env.REDIS_URL
})

redisClient.on('error', error => {
  console.error('Redis error:', error.message)
})

await redisClient.connect()
const path = name => fileURLToPath(new URL(name, import.meta.url))
const { DATABASE_URL, PORTFOLIO_PASSWORD, SESSION_SECRET } = process.env
const production = process.env.NODE_ENV === 'production'
const portfolioEnabled = Boolean(DATABASE_URL && PORTFOLIO_PASSWORD && SESSION_SECRET?.length >= 32)
const pool = portfolioEnabled ? new pg.Pool({
  connectionString: DATABASE_URL,
  connectionTimeoutMillis: 10_000,
  enableChannelBinding: true
}) : null
pool?.on('error', error => console.error('PostgreSQL pool error:', error.code ?? error.name))

app.disable('x-powered-by')
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1)
app.set('views', path('./views'))
app.set('view engine', 'ejs')
app.use(express.static(path('./public')))
app.use(express.urlencoded({ extended: false, limit: '8kb' }))
app.use('/portfolio', session({
  store: new RedisStore({
    client: redisClient,
    prefix: 'stock:'
  }),
  name: 'stock.sid',
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: production,
    maxAge: 4 * 60 * 60 * 1000
  }
}))

const saleLabels = {
  montant_net: 'Montant net exécuté', tpcvm: 'TPCVM', courtage: 'Courtage',
  bourse: 'Commission bourse', reglement_livraison: 'Règlement-livraison',
  frais_achat: 'Frais d’achat', gain_brut: 'Gain brut', gain_net: 'Gain net'
}
const digest = value => createHash('sha256').update(value).digest()
let schemaReady

function initialize() {
  schemaReady ??= readFile(path('./schema.sql'), 'utf8')
    .then(sql => pool.query(sql))
    .catch(error => {
      schemaReady = undefined
      throw error
    })
  return schemaReady
}

function validate(valid, message) {
  if (!valid) throw Object.assign(new Error(message), { status: 400 })
}

function name(value) {
  validate(typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 100, 'Saisis un nom d’action valide.')
  return value.trim()
}

function price(value, allowZero = false) {
  validate(typeof value === 'string' && /^\d{1,12}(\.\d{1,2})?$/.test(value) && (allowZero || Number(value) > 0),
    'Saisis un prix valide avec deux décimales au maximum.')
  return value
}

function quantity(value) {
  validate(typeof value === 'string' && /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 2147483647,
    'Saisis une quantité entière positive.')
  return Number(value)
}

function purchaseId(value) {
  validate(/^\d{1,19}$/.test(value) && BigInt(value) <= 9223372036854775807n, 'Achat invalide.')
  return value
}

function executionTime(value) {
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
    ? new Date(value + ':00Z')
    : null
  validate(date && !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 16) === value && !value.startsWith('0000'),
    'Saisis une date et une heure valides.')
  return value
}

app.get('/', (_req, res) => res.render('calculators'))
app.get('/healthz', (_req, res) => res.send('OK'))
app.use('/portfolio', (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (!portfolioEnabled) {
    return res.status(503).render('portfolio', { available: false })
  }
  req.session.csrf ??= randomBytes(32).toString('hex')
  if (req.method === 'POST' && req.body?.csrf !== req.session.csrf) return res.sendStatus(403)
  res.locals.csrf = req.session.csrf
  res.locals.available = true
  next()
})

app.post('/portfolio/login', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10 }), (req, res, next) => {
  const password = req.body.password
  if (typeof password !== 'string' || !timingSafeEqual(digest(password), digest(PORTFOLIO_PASSWORD))) {
    return res.status(401).render('portfolio', { authorized: false, message: 'Mot de passe incorrect.' })
  }
  req.session.regenerate(error => {
    if (error) return next(error)
    req.session.authorized = true
    req.session.save(error => error ? next(error) : res.redirect(303, '/portfolio'))
  })
})

app.get('/portfolio', async (req, res) => {
  if (!req.session.authorized) return res.render('portfolio', { authorized: false, message: null })
  await initialize()
  const [purchases, history] = await Promise.all([
    pool.query('SELECT id, nom, prix_achat, prix_actuel, quantite FROM portefeuille ORDER BY date_creation DESC, id DESC'),
    pool.query(`SELECT nom, to_char(date_execution, 'DD/MM/YYYY HH24:MI') AS date_execution,
      quantite, prix_achat, prix_execute, montant_net, tpcvm, courtage, bourse, reglement_livraison, frais_achat
      FROM portefeuille_ventes ORDER BY portefeuille_ventes.date_execution DESC, id DESC`)
  ])
  const positions = purchases.rows.map(position)
  const totals = positions.reduce((sum, row) => ({
    cost: sum.cost.plus(row.cost), net: sum.net.plus(row.net)
  }), { cost: new Decimal(0), net: new Decimal(0) })
  totals.returns = totals.cost.isZero() ? 0 : totals.net.div(totals.cost).times(100)
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Casablanca', dateStyle: 'short' }).format()
  res.render('portfolio', {
    authorized: true, positions, totals, money, saleLabels, today,
    history: history.rows.map(row => ({ ...row, ...saleGains(row) }))
  })
})

app.use('/portfolio', (req, res, next) => req.session.authorized ? next() : res.sendStatus(401))

app.post('/portfolio/logout', (req, res, next) => {
  req.session.destroy(error => {
    if (error) return next(error)
    res.clearCookie('stock.sid', { httpOnly: true, sameSite: 'lax', secure: production })
    res.redirect(303, '/portfolio')
  })
})

app.post('/portfolio/purchases', async (req, res) => {
  const values = [name(req.body.nom), price(req.body.prix_achat), quantity(req.body.quantite)]
  await initialize()
  await pool.query('INSERT INTO portefeuille (nom, prix_achat, quantite) VALUES ($1, $2, $3)', values)
  res.redirect(303, '/portfolio')
})

app.post('/portfolio/purchases/:id/price', async (req, res) => {
  const values = [price(req.body.prix_actuel, true), purchaseId(req.params.id)]
  await initialize()
  const result = await pool.query('UPDATE portefeuille SET prix_actuel = $1 WHERE id = $2', values)
  if (!result.rowCount) return res.sendStatus(404)
  res.redirect(303, '/portfolio')
})

app.post('/portfolio/purchases/:id/delete', async (req, res) => {
  const id = purchaseId(req.params.id)
  await initialize()
  await pool.query('DELETE FROM portefeuille WHERE id = $1', [id])
  res.redirect(303, '/portfolio')
})

function estimateRequest(body) {
  return estimate({
    nom: name(body.nom),
    date_execution: executionTime(body.date_execution),
    quantite: quantity(body.quantite),
    prix_achat: price(body.prix_achat),
    prix_execute: price(body.prix_execute)
  })
}

app.post('/portfolio/sales/preview', (req, res) => {
  const sale = estimateRequest(req.body)
  res.render('sale', { sale, saleLabels, money })
})

app.post('/portfolio/sales', async (req, res) => {
  const sale = estimateRequest(req.body)
  await initialize()
  await pool.query(`INSERT INTO portefeuille_ventes
    (nom, date_execution, quantite, prix_achat, prix_execute, montant_net, tpcvm, courtage, bourse, reglement_livraison, frais_achat)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
  [sale.nom, sale.date_execution, sale.quantite, sale.prix_achat, sale.prix_execute, sale.montant_net,
    sale.tpcvm, sale.courtage, sale.bourse, sale.reglement_livraison, sale.frais_achat].map(String))
  res.redirect(303, '/portfolio#historique')
})

app.use((error, _req, res, _next) => {
  const status = error.status >= 400 && error.status < 500 ? error.status : 500
  if (status === 500) console.error('Request failed:', error.code ?? error.name)
  res.status(status).render('error', { message: status === 400 ? error.message : 'Impossible de traiter la demande.' })
})

app.listen(Number(process.env.PORT || 3000), '0.0.0.0')
