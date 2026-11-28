<?php

// Base de données (XAMPP par défaut : utilisateur « root », mot de passe vide)
const DB_HOTE = 'localhost';
const DB_NOM  = 'voltia';
const DB_USER = 'root';
const DB_MDP  = '';

// E-mails envoyés par le formulaire de contact
const EMAIL_DESTINATAIRE = 'contact@voltia.example';
const EMAIL_EXPEDITEUR   = 'no-reply@voltia.example';

// Page d'administration (php/admin.php) : CHANGEZ ce mot de passe
const ADMIN_MDP = 'Voltia@2026';

// Anti-spam
const DELAI_MIN_SECONDES = 3;      // un humain met plus de 3 s à remplir le formulaire
const MESSAGES_MAX       = 3;      // messages maximum par adresse IP...
const MESSAGES_FENETRE   = 10;     // ... sur cette durée (en minutes)

// true = affiche le détail des erreurs du serveur (développement uniquement)
const DEBUG = false;

date_default_timezone_set('Africa/Tunis');

// Boutons suivis : nom envoyé par le JavaScript => libellé affiché dans l'administration
const CLICS = [
    'header_devis'      => 'Menu : « Demander un devis »',
    'hero_services'     => 'Accueil : « Découvrir nos services »',
    'hero_contact'      => 'Accueil : « Nous contacter »',
    'cta_devis_gratuit' => 'Bandeau : « Demander un devis gratuit »',
    'cta_estimer'       => 'Bandeau : « Estimer mon devis en ligne »',
    'contact_envoyer'   => 'Formulaire de contact : « Envoyer le message »',
    'modale_envoyer'    => 'Fenêtre devis : « Recevoir mon devis »',
    'devis_calculer'    => 'Page devis : « Calculer mon devis »',
    'devis_imprimer'    => 'Page devis : « Imprimer / PDF »',
];
