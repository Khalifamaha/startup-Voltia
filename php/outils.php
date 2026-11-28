<?php

require_once __DIR__ . '/config.php';

// Erreur dont le message peut être montré tel quel au visiteur
class ErreurVoltia extends RuntimeException {}


/* ---------- 1. RÉPONSES JSON ---------- */

// Envoie la réponse au JavaScript puis arrête le script
function json_reponse(bool $ok, string $message, array $extra = [], int $code = 200): void
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode(['ok' => $ok, 'message' => $message] + $extra, JSON_UNESCAPED_UNICODE);
    exit;
}

// À appeler en tête des scripts qui répondent en JSON : toute erreur devient une réponse JSON propre
function mode_json(): void
{
    ini_set('display_errors', '0');
    header('X-Content-Type-Options: nosniff');
    set_exception_handler(function ($e) {
        error_log('[Voltia] ' . $e->getMessage());
        $visible = ($e instanceof ErreurVoltia) || DEBUG;
        json_reponse(false, $visible ? $e->getMessage() : 'Erreur du serveur. Réessayez plus tard.', [], 500);
    });
}

function exiger_post(): void
{
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
        json_reponse(false, 'Méthode non autorisée.', [], 405);
    }
}


/* ---------- 2. BASE DE DONNÉES ---------- */

// Connexion unique (créée au premier appel). Toutes les requêtes du site sont PRÉPARÉES :
// les valeurs sont envoyées séparément de la requête, ce qui empêche les injections SQL.
function base(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        try {
            $pdo = new PDO(
                'mysql:host=' . DB_HOTE . ';dbname=' . DB_NOM . ';charset=utf8mb4',
                DB_USER,
                DB_MDP,
                [
                    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    PDO::ATTR_EMULATE_PREPARES   => false,
                ]
            );
        } catch (PDOException $e) {
            error_log('[Voltia] Connexion MySQL : ' . $e->getMessage());
            throw new ErreurVoltia('Connexion à la base de données impossible. Vérifiez que MySQL est démarré et les réglages de php/config.php.');
        }
    }
    return $pdo;
}


/* ---------- 3. SESSION ET CSRF ---------- */

function demarrer_session(): void
{
    if (session_status() === PHP_SESSION_NONE) {
        session_set_cookie_params([
            'httponly' => true,       // le cookie est invisible pour le JavaScript
            'samesite' => 'Lax',      // et n'est pas envoyé par les sites tiers
            'secure'   => !empty($_SERVER['HTTPS']),
        ]);
        session_start();
    }
}

// Jeton secret propre à la session : seul notre site peut l'envoyer avec le formulaire (anti-CSRF)
function jeton_csrf(): string
{
    demarrer_session();
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf'];
}

function verifier_csrf(): void
{
    demarrer_session();
    $envoye = (string) ($_POST['csrf'] ?? '');
    if ($envoye === '' || !hash_equals((string) ($_SESSION['csrf'] ?? ''), $envoye)) {
        json_reponse(false, 'Session expirée : rechargez la page puis réessayez.', ['code' => 'csrf'], 403);
    }
}


/* ---------- 4. LECTURE DES CHAMPS ---------- */

// Lit un champ POST : texte UTF-8 valide, sans espaces autour ni caractères de contrôle
function champ(string $nom): string
{
    $v = $_POST[$nom] ?? '';
    if (!is_string($v) || !mb_check_encoding($v, 'UTF-8')) {
        return '';
    }
    return trim(preg_replace('/[^\P{C}\n\r\t]/u', '', $v));
}

// Pour afficher une donnée dans une page HTML (empêche l'injection de code, « XSS »)
function h($texte): string
{
    return htmlspecialchars((string) $texte, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

// Seule l'adresse vue par le serveur est fiable (les en-têtes X-Forwarded-For sont falsifiables)
function ip_client(): string
{
    return substr($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0', 0, 45);
}


/* ---------- 5. ANTI-SPAM ---------- */

// Nombre d'actions d'un type donné faites par cette IP pendant les N dernières minutes
function nb_tentatives(string $type, int $minutes): int
{
    $req = base()->prepare('SELECT COUNT(*) FROM tentatives WHERE type = ? AND ip = ? AND cree_le > (NOW() - INTERVAL ? MINUTE)');
    $req->execute([$type, ip_client(), $minutes]);
    return (int) $req->fetchColumn();
}

function noter_tentative(string $type): void
{
    $req = base()->prepare('INSERT INTO tentatives (type, ip) VALUES (?, ?)');
    $req->execute([$type, ip_client()]);
    base()->exec('DELETE FROM tentatives WHERE cree_le < (NOW() - INTERVAL 1 DAY)');   // ménage
}


/* ---------- 6. RÈGLES DE VALIDATION ----------
   Chaque fonction renvoie un message d'erreur, ou "" si la valeur est valide.
   Ce sont les mêmes règles que celles du JavaScript : le navigateur peut être
   contourné, donc le serveur revérifie TOUT. */

function erreur_nom(string $v): string
{
    if ($v === '') return 'Veuillez saisir votre nom.';
    $n = mb_strlen($v);
    if ($n < 2 || $n > 80) return 'Le nom doit contenir entre 2 et 80 caractères.';
    if (!preg_match('/^\p{L}[\p{L} \'’.-]*$/u', $v)) return 'Le nom ne peut contenir que des lettres, espaces, apostrophes ou tirets.';
    return '';
}

function erreur_email(string $v): string
{
    if ($v === '') return 'Veuillez saisir votre adresse e-mail.';
    if (strlen($v) > 150 || !filter_var($v, FILTER_VALIDATE_EMAIL)) return 'Adresse e-mail invalide (exemple : nom@entreprise.com).';
    return '';
}

// Téléphone facultatif : 8 chiffres tunisiens (avec ou sans +216)
function erreur_tel(string $v): string
{
    if ($v === '') return '';
    $c = preg_replace('/[\s.()-]/', '', $v);
    if (!preg_match('/^\+?\d+$/', $c)) return 'Le numéro ne doit contenir que des chiffres.';
    $c = preg_replace('/^(\+|00)216/', '', $c);
    return preg_match('/^[2-9]\d{7}$/', $c) ? '' : 'Numéro tunisien invalide : 8 chiffres attendus (ex. 98 123 456).';
}

function chiffres_tel(string $v): string
{
    return preg_replace('/^216/', '', preg_replace('/\D/', '', $v));
}

function erreur_mdp(string $v): string
{
    if ($v === '') return 'Veuillez choisir un mot de passe.';
    $manque = [];
    if (strlen($v) < 8)               $manque[] = '8 caractères';
    if (!preg_match('/[a-z]/', $v))   $manque[] = 'une minuscule';
    if (!preg_match('/[A-Z]/', $v))   $manque[] = 'une majuscule';
    if (!preg_match('/\d/', $v))      $manque[] = 'un chiffre';
    if (strlen($v) > 200)             return 'Mot de passe trop long (200 caractères maximum).';
    return $manque ? 'Le mot de passe doit contenir au moins : ' . implode(', ', $manque) . '.' : '';
}


/* ---------- 7. STATISTIQUES (page d'administration) ---------- */

// Les 4 chiffres affichés en haut du tableau de bord
function statistiques(): array
{
    $pdo = base();
    return [
        'messages' => (int) $pdo->query('SELECT COUNT(*) FROM messages')->fetchColumn(),
        'clics'    => (int) $pdo->query('SELECT COALESCE(SUM(total), 0) FROM clics')->fetchColumn(),
        'comptes'  => (int) $pdo->query('SELECT COUNT(*) FROM utilisateurs')->fetchColumn(),
        'devis'    => (int) $pdo->query('SELECT COUNT(*) FROM devis')->fetchColumn(),
    ];
}


/* ---------- 8. UTILISATEUR CONNECTÉ ---------- */

function utilisateur_connecte(): ?array
{
    demarrer_session();
    if (empty($_SESSION['uid'])) {
        return null;
    }
    $req = base()->prepare('SELECT id, nom, email FROM utilisateurs WHERE id = ?');
    $req->execute([$_SESSION['uid']]);
    return $req->fetch() ?: null;
}
