<?php
require __DIR__ . '/outils.php';
mode_json();
exiger_post();

// Seuls les boutons de la liste CLICS (config.php) sont acceptés : pas de nom inventé
$nom = champ('nom');
if (!isset(CLICS[$nom])) {
    json_reponse(false, 'Bouton inconnu.', [], 400);
}

// Limite : 30 clics par minute et par visiteur (évite de gonfler les compteurs)
demarrer_session();
if (time() - (int) ($_SESSION['clics_debut'] ?? 0) > 60) {
    $_SESSION['clics_debut'] = time();
    $_SESSION['clics_n'] = 0;
}
if (++$_SESSION['clics_n'] > 30) {
    json_reponse(false, 'Trop de clics.', [], 429);
}

// Première fois : la ligne est créée avec total = 1 ; sinon le total augmente de 1
$req = base()->prepare(
    'INSERT INTO clics (nom, total) VALUES (?, 1)
     ON DUPLICATE KEY UPDATE total = total + 1, dernier_clic = NOW()'
);
$req->execute([$nom]);

json_reponse(true, 'Clic enregistré.');
