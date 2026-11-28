<?php
require __DIR__ . '/outils.php';
mode_json();
demarrer_session();

if (empty($_SESSION['admin'])) {
    json_reponse(false, 'Accès réservé à l\'administrateur.', [], 401);
}
session_write_close();           // on libère la session : la page peut faire d'autres requêtes

$lignes = base()->query('SELECT nom, total, dernier_clic FROM clics')->fetchAll(PDO::FETCH_UNIQUE);

$liste = [];
$somme = 0;
foreach (CLICS as $nom => $libelle) {
    $total = (int) ($lignes[$nom]['total'] ?? 0);
    $somme += $total;
    $liste[] = [
        'libelle' => $libelle,
        'total'   => $total,
        'dernier' => $lignes[$nom]['dernier_clic'] ?? null,
    ];
}

json_reponse(true, 'OK', ['compteurs' => $liste, 'somme' => $somme, 'stats' => statistiques()]);
