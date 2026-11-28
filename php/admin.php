<?php

require __DIR__ . '/outils.php';
demarrer_session();
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');                  // la page ne peut pas être affichée dans l'iframe d'un autre site
ini_set('display_errors', '0');

$erreur = '';
$messages = [];
$compteurs = [];
$stats = ['messages' => 0, 'clics' => 0, 'comptes' => 0, 'devis' => 0];
$csrf = jeton_csrf();

try {
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
        if (!hash_equals($csrf, (string) ($_POST['csrf'] ?? ''))) {
            $erreur = 'Session expirée. Réessayez.';
        } elseif (champ('action') === 'deconnexion') {
            $_SESSION = [];
            session_destroy();
            header('Location: admin.php');
            exit;
        } elseif (nb_tentatives('admin', 15) >= 5) {
            $erreur = 'Trop de tentatives. Réessayez dans 15 minutes.';
        } elseif (hash_equals(ADMIN_MDP, (string) ($_POST['mdp'] ?? ''))) {
            session_regenerate_id(true);
            $_SESSION['admin'] = true;
            header('Location: admin.php');
            exit;
        } else {
            noter_tentative('admin');
            $erreur = 'Mot de passe incorrect.';
        }
    }

    if (!empty($_SESSION['admin'])) {
        $pdo = base();
        $stats = statistiques();
        $messages = $pdo->query('SELECT * FROM messages ORDER BY id DESC LIMIT 50')->fetchAll();
        $lignes = $pdo->query('SELECT nom, total, dernier_clic FROM clics')->fetchAll(PDO::FETCH_UNIQUE);
        foreach (CLICS as $nom => $libelle) {
            $compteurs[] = ['libelle' => $libelle, 'total' => (int) ($lignes[$nom]['total'] ?? 0), 'dernier' => $lignes[$nom]['dernier_clic'] ?? null];
        }
    }
} catch (Throwable $e) {
    error_log('[Voltia] admin : ' . $e->getMessage());
    $erreur = ($e instanceof ErreurVoltia) ? $e->getMessage() : 'Erreur du serveur.';
}
$connecte = !empty($_SESSION['admin']);

// Petits outils d'affichage
function initiales(string $nom): string
{
    $mots = preg_split('/\s+/u', trim($nom));
    $i = mb_strtoupper(mb_substr($mots[0] ?? '?', 0, 1));
    if (count($mots) > 1) $i .= mb_strtoupper(mb_substr(end($mots), 0, 1));
    return $i;
}
function date_fr(string $d): string { return date('d/m/Y à H:i', strtotime($d)); }

$maxClics = $compteurs ? max(array_column($compteurs, 'total')) : 0;
$logo = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" focusable="false"><rect width="24" height="24" rx="7" fill="#1769e0"/><path d="M13.5 3.5 6.5 13.5h4.5l-1 7 7.5-10.5H12.5z" fill="#fff"/></svg>';
?>
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Administration | Voltia</title>
  <meta name="robots" content="noindex">
  <link rel="icon" href="data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2064%2064'%3E%3Crect%20width='64'%20height='64'%20rx='16'%20fill='%231769e0'/%3E%3Cpath%20d='M36%208%2018%2036h12l-4%2020%2020-30H34z'%20fill='%23fff'/%3E%3C/svg%3E">
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&amp;display=swap">
  <link rel="stylesheet" href="../admin.css">
<?php if ($connecte): ?>
  <script src="../js/admin.js" defer></script>
<?php endif; ?>
</head>
<body class="<?= $connecte ? 'adm' : 'adm adm-login-page' ?>">

<?php if (!$connecte): ?>
  <main class="login">
    <div class="login-card">
      <div class="brand"><?= $logo ?><span>voltia<span class="dot">.</span></span></div>
      <h1>Espace administrateur</h1>
      <p class="muted">Connectez-vous pour consulter les messages et les statistiques.</p>

<?php if ($erreur !== ''): ?>
      <p class="alert" role="alert"><?= h($erreur) ?></p>
<?php endif; ?>

      <form method="post" action="admin.php">
        <label for="mdp">Mot de passe</label>
        <input id="mdp" name="mdp" type="password" autocomplete="current-password" required autofocus>
        <input type="hidden" name="csrf" value="<?= h($csrf) ?>">
        <button class="btn-primary" type="submit">Se connecter</button>
      </form>
      <a class="back" href="../index.html">← Retour au site</a>
    </div>
  </main>

<?php else: ?>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand"><?= $logo ?><span>voltia<span class="dot">.</span></span><em>Administration</em></div>
      <div class="topbar-actions">
        <a class="btn-ghost" href="../index.html">← Voir le site</a>
        <form method="post" action="admin.php">
          <input type="hidden" name="csrf" value="<?= h($csrf) ?>">
          <input type="hidden" name="action" value="deconnexion">
          <button class="btn-light" type="submit">Se déconnecter</button>
        </form>
      </div>
    </div>
  </header>

  <main class="dash">
<?php if ($erreur !== ''): ?>
    <p class="alert" role="alert"><?= h($erreur) ?></p>
<?php endif; ?>

    <div class="dash-title">
      <h1>Tableau de bord</h1>
      <p class="muted" id="maj" aria-live="polite">Mise à jour automatique toutes les 5 secondes.</p>
    </div>

    <section class="stats" aria-label="Statistiques">
      <article class="stat tone-blue">
        <span class="stat-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg></span>
        <p class="stat-value" data-stat="messages"><?= $stats['messages'] ?></p>
        <p class="stat-label">Messages reçus</p>
      </article>
      <article class="stat tone-green">
        <span class="stat-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 9l5 12 1.8-5.2L21 14z"/><path d="M7.2 2.2 8 5.1M5.1 8l-2.9-.8M14 4.1 12 6M6 12l-1.9 2"/></svg></span>
        <p class="stat-value" data-stat="clics"><?= $stats['clics'] ?></p>
        <p class="stat-label">Clics enregistrés</p>
      </article>
      <article class="stat tone-violet">
        <span class="stat-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></svg></span>
        <p class="stat-value" data-stat="comptes"><?= $stats['comptes'] ?></p>
        <p class="stat-label">Comptes clients</p>
      </article>
      <article class="stat tone-orange">
        <span class="stat-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg></span>
        <p class="stat-value" data-stat="devis"><?= $stats['devis'] ?></p>
        <p class="stat-label">Devis calculés</p>
      </article>
    </section>

    <section class="panel" aria-labelledby="t-clics">
      <div class="panel-head">
        <h2 id="t-clics">Clics par bouton</h2>
        <p class="muted">Compteurs enregistrés côté serveur (table <code>clics</code>)</p>
      </div>
      <ul class="bars" id="compteurs">
<?php foreach ($compteurs as $c): ?>
        <li>
          <div class="bar-top"><span><?= h($c['libelle']) ?></span><strong><?= $c['total'] ?></strong></div>
          <div class="bar"><i style="width: <?= $maxClics > 0 ? round(100 * $c['total'] / $maxClics) : 0 ?>%"></i></div>
          <small class="muted"><?= $c['dernier'] ? 'Dernier clic : ' . h(date_fr($c['dernier'])) : 'Aucun clic pour le moment' ?></small>
        </li>
<?php endforeach; ?>
      </ul>
    </section>

    <section class="panel" aria-labelledby="t-msg">
      <div class="panel-head panel-head-row">
        <div>
          <h2 id="t-msg">Messages reçus</h2>
          <p class="muted">Les 50 derniers messages (table <code>messages</code>)</p>
        </div>
        <label class="search"><span class="visually-hidden">Rechercher un message</span>
          <input id="recherche" type="search" placeholder="Rechercher un message…" autocomplete="off">
        </label>
      </div>

<?php if (!$messages): ?>
      <p class="empty">Aucun message pour le moment.</p>
<?php else: ?>
      <ul class="messages" id="messages">
<?php foreach ($messages as $m): ?>
        <li class="msg-card">
          <span class="avatar" aria-hidden="true"><?= h(initiales($m['nom'])) ?></span>
          <div class="msg-body">
            <div class="msg-head">
              <strong><?= h($m['nom']) ?></strong>
              <span class="badge <?= $m['source'] === 'modale' ? 'badge-violet' : 'badge-blue' ?>"><?= $m['source'] === 'modale' ? 'Fenêtre devis' : 'Contact' ?></span>
              <span class="badge badge-gray"><?= h($m['sujet']) ?></span>
              <span class="badge <?= $m['email_envoye'] ? 'badge-green' : 'badge-orange' ?>"><?= $m['email_envoye'] ? 'E-mail envoyé' : 'E-mail en journal' ?></span>
            </div>
            <p class="msg-contact"><a href="mailto:<?= h($m['email']) ?>"><?= h($m['email']) ?></a><?= $m['tel'] ? ' · ' . h($m['tel']) : '' ?></p>
            <p class="msg-text"><?= nl2br(h($m['message'])) ?></p>
          </div>
          <time class="msg-date" datetime="<?= h($m['cree_le']) ?>"><?= h(date_fr($m['cree_le'])) ?></time>
        </li>
<?php endforeach; ?>
      </ul>
      <p class="empty" id="aucun-resultat" hidden>Aucun message ne correspond à votre recherche.</p>
<?php endif; ?>
    </section>
  </main>
<?php endif; ?>
</body>
</html>
