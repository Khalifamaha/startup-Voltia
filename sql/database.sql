-- ==========================================================
-- VOLTIA — database.sql : création de la base de données
-- Import : phpMyAdmin > onglet « Importer » > choisir ce fichier
-- (ou en ligne de commande : mysql -u root < sql/database.sql)
-- ==========================================================

CREATE DATABASE IF NOT EXISTS voltia
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE voltia;

-- Messages du formulaire de contact et de la fenêtre « Demander un devis »
CREATE TABLE IF NOT EXISTS messages (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  source        ENUM('contact', 'modale') NOT NULL DEFAULT 'contact',
  nom           VARCHAR(80)  NOT NULL,
  email         VARCHAR(150) NOT NULL,
  tel           VARCHAR(20)  NULL,
  sujet         VARCHAR(40)  NOT NULL,
  message       TEXT         NOT NULL,
  ip            VARCHAR(45)  NOT NULL,
  navigateur    VARCHAR(255) NULL,
  email_envoye  TINYINT(1)   NOT NULL DEFAULT 0,
  cree_le       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Compteurs de clics : une ligne par bouton suivi
CREATE TABLE IF NOT EXISTS clics (
  nom           VARCHAR(40)  NOT NULL PRIMARY KEY,
  total         INT UNSIGNED NOT NULL DEFAULT 0,
  dernier_clic  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Comptes clients (mot de passe stocké sous forme de hachage, jamais en clair)
CREATE TABLE IF NOT EXISTS utilisateurs (
  id        INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  nom       VARCHAR(80)  NOT NULL,
  email     VARCHAR(150) NOT NULL UNIQUE,
  mdp_hash  VARCHAR(255) NOT NULL,
  cree_le   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Devis calculés par le serveur (le détail complet est conservé en JSON)
CREATE TABLE IF NOT EXISTS devis (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  numero          VARCHAR(20)  NOT NULL UNIQUE,
  utilisateur_id  INT UNSIGNED NOT NULL,
  entreprise      VARCHAR(60)  NOT NULL,
  total_ttc       INT          NOT NULL,
  contenu         TEXT         NOT NULL,
  cree_le         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (utilisateur_id) REFERENCES utilisateurs(id) ON DELETE CASCADE
);

-- Journal des tentatives (messages, connexions) pour limiter les abus par adresse IP
CREATE TABLE IF NOT EXISTS tentatives (
  id       INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  type     VARCHAR(20)  NOT NULL,
  ip       VARCHAR(45)  NOT NULL,
  cree_le  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_tentatives (type, ip, cree_le)
);
