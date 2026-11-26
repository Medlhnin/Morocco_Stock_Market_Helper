CREATE TABLE IF NOT EXISTS portefeuille (
  id BIGSERIAL PRIMARY KEY,
  nom TEXT NOT NULL CHECK (length(trim(nom)) > 0),
  prix_achat NUMERIC NOT NULL CHECK (prix_achat > 0),
  prix_actuel NUMERIC CHECK (prix_actuel >= 0),
  quantite INTEGER NOT NULL CHECK (quantite > 0),
  date_creation TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS portefeuille_ventes (
    id BIGSERIAL PRIMARY KEY,
    nom TEXT NOT NULL CHECK (length(trim(nom)) > 0),
    date_execution TIMESTAMP NOT NULL,
    quantite INTEGER NOT NULL CHECK (quantite > 0),
    prix_achat NUMERIC NOT NULL CHECK (prix_achat > 0),
    prix_execute NUMERIC NOT NULL CHECK (prix_execute > 0),
    montant_net NUMERIC NOT NULL CHECK (montant_net >= 0),
    tpcvm NUMERIC NOT NULL CHECK (tpcvm >= 0),
    courtage NUMERIC NOT NULL CHECK (courtage >= 0),
    bourse NUMERIC NOT NULL CHECK (bourse >= 0),
    reglement_livraison NUMERIC NOT NULL CHECK (reglement_livraison >= 0),
    frais_achat NUMERIC NOT NULL CHECK (frais_achat >= 0)
);
