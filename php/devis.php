<?php
require __DIR__ . '/outils.php';
mode_json();
exiger_post();
verifier_csrf();

$utilisateur = utilisateur_connecte();
if (!$utilisateur) {
    json_reponse(false, 'Votre session a expiré. Reconnectez-vous.', ['code' => 'session'], 401);
}

const TVA = 0.19;

// Potentiel d'économie moyen selon le secteur (part de la facture)
const POTENTIEL = ['hotel' => 0.28, 'industrie' => 0.22, 'commerce' => 0.25, 'bureaux' => 0.30, 'sante' => 0.20, 'autre' => 0.20];

// Part du potentiel que chaque service permet de réaliser (le total fait 100 %)
const PART = ['audit' => 0.40, 'suivi' => 0.35, 'conseil' => 0.25];

$action = champ('action');
if ($action === 'calculer') {
    calculer($utilisateur);
} elseif ($action === 'liste') {
    json_reponse(true, 'OK', ['historique' => historique($utilisateur['id'])]);
} elseif ($action === 'supprimer') {
    $req = base()->prepare('DELETE FROM devis WHERE numero = ? AND utilisateur_id = ?');
    $req->execute([champ('numero'), $utilisateur['id']]);
    json_reponse(true, 'Devis supprimé.', ['historique' => historique($utilisateur['id'])]);
} else {
    json_reponse(false, 'Action inconnue.', [], 400);
}


function calculer(array $utilisateur): void
{
    $nom     = preg_replace('/\s+/u', ' ', champ('entreprise'));
    $secteur = champ('secteur');
    $sites   = champ('sites');
    $surface = champ('surface');
    $facture = champ('facture');
    $services = [
        'audit'   => isset($_POST['svc_audit']),
        'suivi'   => isset($_POST['svc_suivi']),
        'conseil' => isset($_POST['svc_conseil']),
    ];

    $erreurs = [];
    if ($nom === '')                                   $erreurs['entreprise'] = 'Veuillez saisir le nom de l\'entreprise.';
    elseif (mb_strlen($nom) < 2 || mb_strlen($nom) > 60) $erreurs['entreprise'] = 'Le nom doit contenir entre 2 et 60 caractères.';
    if (!isset(POTENTIEL[$secteur]))                   $erreurs['secteur'] = 'Veuillez choisir votre secteur d\'activité.';
    if (!ctype_digit($sites) || $sites < 1 || $sites > 50) $erreurs['sites'] = 'Entre 1 et 50 sites (nombre entier).';
    if (!is_numeric($surface) || $surface < 20 || $surface > 100000) $erreurs['surface'] = 'La surface doit être comprise entre 20 et 100 000 m².';
    if (!is_numeric($facture) || $facture < 100 || $facture > 1000000) $erreurs['facture'] = 'Le montant doit être compris entre 100 et 1 000 000 TND par mois.';
    if (!in_array(true, $services, true))              $erreurs['svc_audit'] = 'Choisissez au moins un service.';

    if ($erreurs) {
        json_reponse(false, 'Veuillez corriger les champs signalés.', ['erreurs' => $erreurs], 422);
    }

    $sites   = (int) $sites;
    $surface = (float) $surface;
    $facture = (float) $facture;

    $devis = [
        'id'         => '',
        'creeLe'     => date(DATE_ATOM),
        'client'     => ['nom' => $utilisateur['nom'], 'email' => $utilisateur['email']],
        'entreprise' => [
            'nom' => $nom, 'secteur' => $secteur, 'sites' => $sites,
            'surface' => propre($surface), 'facture' => propre($facture), 'services' => $services,
        ],
        'resultat'   => calculer_devis($sites, $surface, $facture, POTENTIEL[$secteur], $services),
    ];

    // Numéro unique : DV-20261126-4821 (on recommence si le numéro existe déjà)
    for ($essai = 0; $essai < 5; $essai++) {
        $devis['id'] = 'DV-' . date('Ymd') . '-' . random_int(1000, 9999);
        try {
            $req = base()->prepare('INSERT INTO devis (numero, utilisateur_id, entreprise, total_ttc, contenu) VALUES (?, ?, ?, ?, ?)');
            $req->execute([$devis['id'], $utilisateur['id'], $nom, $devis['resultat']['annee1TTC'], json_encode($devis, JSON_UNESCAPED_UNICODE)]);
            break;
        } catch (PDOException $e) {
            if ($e->getCode() !== '23000' || $essai === 4) throw $e;
        }
    }

    json_reponse(true, 'Devis calculé.', ['devis' => $devis, 'historique' => historique($utilisateur['id'])]);
}

// Les 10 derniers devis de l'utilisateur
function historique(int $utilisateurId): array
{
    $req = base()->prepare('SELECT contenu FROM devis WHERE utilisateur_id = ? ORDER BY id DESC LIMIT 10');
    $req->execute([$utilisateurId]);
    return array_map(fn($ligne) => json_decode($ligne['contenu'], true), $req->fetchAll());
}

// 1500.0 -> 1500 (JSON plus propre)
function propre(float $n)
{
    return $n == floor($n) ? (int) $n : round($n, 2);
}

// Espace insécable fine entre les milliers, comme toLocaleString("fr-FR") en JavaScript
function milliers(float $n): string
{
    return number_format(round($n), 0, ',', "\u{202F}");
}

function calculer_devis(int $sites, float $surface, float $facture, float $potentiel, array $services): array
{
    $pluriel = $sites > 1 ? 's' : '';
    $lignes = [];

    if ($services['audit']) {
        $lignes[] = [
            'libelle' => 'Audit énergétique',
            'detail' => '600 TND + 1,5 TND/m² × ' . milliers($surface) . ' m²',
            'frequence' => 'unique',
            'ht' => (int) round(600 + 1.5 * $surface),
        ];
    }
    if ($services['suivi']) {
        $lignes[] = [
            'libelle' => 'Suivi intelligent',
            'detail' => "80 TND × $sites site$pluriel + 1,5 % de la facture",
            'frequence' => 'mensuel',
            'ht' => (int) round(80 * $sites + 0.015 * $facture),
        ];
    }
    if ($services['conseil']) {
        $lignes[] = [
            'libelle' => 'Conseil durable',
            'detail' => "700 TND + 150 TND × $sites site$pluriel",
            'frequence' => 'unique',
            'ht' => 700 + 150 * $sites,
        ];
    }

    $uniqueHT  = 0;
    $mensuelHT = 0;
    foreach ($lignes as $l) {
        if ($l['frequence'] === 'unique') $uniqueHT += $l['ht']; else $mensuelHT += $l['ht'];
    }
    $annee1HT = $uniqueHT + 12 * $mensuelHT;
    $tva = (int) round($annee1HT * TVA);

    // Estimation des économies
    $partRealisee = 0.0;
    foreach (PART as $service => $part) {
        if ($services[$service]) $partRealisee += $part;
    }
    $economieMensuelle = (int) round($facture * $potentiel * $partRealisee);
    $gainMensuelNet = $economieMensuelle - $mensuelHT;
    $retourMois = $uniqueHT === 0 ? 0 : ($gainMensuelNet > 0 ? (int) ceil($uniqueHT / $gainMensuelNet) : null);

    return [
        'lignes' => $lignes, 'uniqueHT' => $uniqueHT, 'mensuelHT' => $mensuelHT,
        'annee1HT' => $annee1HT, 'tva' => $tva, 'annee1TTC' => $annee1HT + $tva,
        'economieMensuelle' => $economieMensuelle, 'economieAnnuelle' => $economieMensuelle * 12,
        'gainNetAnnee1' => $economieMensuelle * 12 - $annee1HT,
        'retourMois' => $retourMois,
        'factureApres' => propre(max(0, $facture - $economieMensuelle)),
        'potentiel' => $potentiel,
    ];
}
