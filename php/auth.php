<?php
require __DIR__ . '/outils.php';
mode_json();
exiger_post();
demarrer_session();

// Hachage « leurre » : on le vérifie quand l'e-mail n'existe pas, pour que la réponse
// prenne le même temps (on ne révèle pas si un compte existe).
const HASH_FACTICE = '$2y$10$UP.4qoeBd5s/tzgs.kYS3OzgVBZHs.6YWPWYLvT/SCIj/Q28rxf.a';

$action = champ('action');

// Lecture seule : « qui est connecté ? » (permet de garder la session après un rechargement)
if ($action === 'moi') {
    $u = utilisateur_connecte();
    json_reponse(true, $u ? 'Connecté.' : 'Non connecté.', ['utilisateur' => $u ? ['nom' => $u['nom'], 'email' => $u['email']] : null]);
}

verifier_csrf();

if (champ('website') !== '') {                      // champ piège rempli : robot
    json_reponse(false, 'Requête refusée.', [], 400);
}

if ($action === 'inscription') inscription();
elseif ($action === 'connexion') connexion();
elseif ($action === 'deconnexion') deconnexion();
else json_reponse(false, 'Action inconnue.', [], 400);


function inscription(): void
{
    if (nb_tentatives('inscription', 60) >= 5) {
        json_reponse(false, 'Trop de comptes créés depuis votre connexion. Réessayez plus tard.', [], 429);
    }

    $nom   = preg_replace('/\s+/u', ' ', champ('nom'));
    $email = strtolower(champ('email'));
    $mdp   = (string) ($_POST['mdp'] ?? '');         // le mot de passe n'est pas « nettoyé » : les espaces comptent

    $erreurs = array_filter([
        'nom'   => erreur_nom($nom),
        'email' => erreur_email($email),
        'mdp'   => erreur_mdp($mdp),
        'mdp2'  => $mdp === (string) ($_POST['mdp2'] ?? '') ? '' : 'Les deux mots de passe ne sont pas identiques.',
        'rgpd'  => isset($_POST['rgpd']) ? '' : 'Vous devez accepter pour pouvoir envoyer le formulaire.',
    ]);
    if ($erreurs) {
        json_reponse(false, 'Veuillez corriger les champs signalés.', ['erreurs' => $erreurs], 422);
    }

    try {
        $req = base()->prepare('INSERT INTO utilisateurs (nom, email, mdp_hash) VALUES (?, ?, ?)');
        $req->execute([$nom, $email, password_hash($mdp, PASSWORD_DEFAULT)]);
    } catch (PDOException $e) {
        if ($e->getCode() === '23000') {            // e-mail déjà utilisé (contrainte UNIQUE)
            noter_tentative('inscription');
            json_reponse(false, 'Un compte existe déjà avec cet e-mail. Utilisez l\'onglet « Se connecter ».', [], 409);
        }
        throw $e;
    }

    $id = (int) base()->lastInsertId();             // à lire AVANT toute autre insertion (sinon on obtient l'id de celle-ci)
    noter_tentative('inscription');
    ouvrir_session($id);
    json_reponse(true, 'Compte créé.', ['utilisateur' => ['nom' => $nom, 'email' => $email]]);
}

function connexion(): void
{
    if (nb_tentatives('connexion', 15) >= 5) {
        json_reponse(false, 'Trop de tentatives. Réessayez dans quelques minutes.', [], 429);
    }

    $email = strtolower(champ('email'));
    $mdp   = (string) ($_POST['mdpConnexion'] ?? '');

    $req = base()->prepare('SELECT id, nom, email, mdp_hash FROM utilisateurs WHERE email = ?');
    $req->execute([$email]);
    $u = $req->fetch();

    $ok = password_verify($mdp, $u['mdp_hash'] ?? HASH_FACTICE) && $u;
    if (!$ok) {
        noter_tentative('connexion');
        // Même message dans les deux cas : on ne révèle pas si l'e-mail existe
        json_reponse(false, 'E-mail ou mot de passe incorrect.', [], 401);
    }

    ouvrir_session((int) $u['id']);
    json_reponse(true, 'Connecté.', ['utilisateur' => ['nom' => $u['nom'], 'email' => $u['email']]]);
}

function deconnexion(): void
{
    unset($_SESSION['uid']);                        // on garde le jeton CSRF : le formulaire de connexion reste utilisable
    session_regenerate_id(true);
    json_reponse(true, 'Déconnecté.');
}

// Nouvel identifiant de session : empêche le vol de session (« session fixation »)
function ouvrir_session(int $id): void
{
    session_regenerate_id(true);
    $_SESSION['uid'] = $id;
}
