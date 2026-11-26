# Stock Helper

Node.js and Express port of the Streamlit trading simulator. The browser runs the four calculators. Express handles portfolio access, purchase and price updates, and the sales journal. The sales form displays a review page with estimated fees and gains before saving.

## Run locally

1. Install Node.js 24.
2. From this directory, run `npm ci`.
3. Copy `.env.example` to `.env` (PowerShell: `Copy-Item .env.example .env`).
4. Fill in the environment variables below, then run `npm start`.
5. Open [http://localhost:3000](http://localhost:3000). The calculators also work with an empty configuration.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string. For Neon, use a newly issued connection string with TLS enabled. |
| `PORTFOLIO_PASSWORD` | New, strong shared password for the portfolio and sales journal. |
| `SESSION_SECRET` | Random secret, at least 32 characters. Generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. |

The app uses the existing `portefeuille` and `portefeuille_ventes` tables. On the first authenticated portfolio load it runs `schema.sql`, which creates missing tables. The database role needs the relevant table and sequence permissions and permission to create tables in the target schema. Keep `.env` out of Git. Rotate any database credential or portfolio password previously committed or shared.

## Deploy to Render

1. Push the contents of this directory to a GitHub repository. If the app sits inside a larger repository, set the service's **Root Directory** to this folder.
2. Create a **Web Service**, connect the repository and choose **Node**.
3. Use build command `npm ci`, start command `npm start`, and health check path `/healthz`.
4. In the service's environment settings, add the three variables above plus `NODE_ENV=production` and `TRUST_PROXY=1`. The app listens on Render's `PORT`.
5. Open the HTTPS URL shown in Render. Check the calculators and sign in to confirm the database connection. Test writes on a separate development database before pointing the app at the live portfolio.

[Render’s Node deployment instructions](https://render.com/docs/deploy-node-express-app)

This version assumes one app instance. Login sessions are kept in memory and expire on restart. Portfolio and sales data persist in PostgreSQL. When using another host behind a proxy, set `TRUST_PROXY=1` only if a single trusted proxy sits in front of the app.
