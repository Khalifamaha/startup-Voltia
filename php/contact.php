<?php
require __DIR__ . '/outils.php';
mode_json();
exiger_post();
verifier_csrf();

const SUJETS_CONTACT = ['Audit énergétique', 'Suivi intelligent', 'Conseil durable', 'Autre demande'];

/* ---------- 1. Anti-spam ---------- */

// a) Champ piège : invisible pour un humain, rempli par les robots.
//    On répond « succès » pour ne pas leur apprendre qu'ils sont repérés, mais on n'enregistre rien.
if (champ('website') !== '') {
    json_reponse(true, 'Merci, votre message a bien été envoyé.');
}

// b) Délai minimal entre l'ouverture de la page et l'envoi
if (time() - (int) ($_SESSION['t0'] ?? 0) < DELAI_MIN_SECONDES) {
    json_reponse(false, 'Envoi trop rapide. Patientez quelques secondes puis réessayez.', [], 429);
}

// c) Limite par adresse IP
if (nb_tentatives('message', MESSAGES_FENETRE) >= MESSAGES_MAX) {
    json_reponse(false, 'Trop de messages envoyés depuis votre connexion. Réessayez dans quelques minutes.', [], 429);
}

/* ---------- 2. Vérification des champs ---------- */

$source  = champ('source') === 'modale' ? 'modale' : 'contact';
$nom     = preg_replace('/\s+/u', ' ', champ('nom'));
$email   = champ('email');
$tel     = champ('tel');
$sujet   = champ('sujet');
$message = champ('message');

$erreurs = [
    'nom'   => erreur_nom($nom),
    'email' => erreur_email($email),
    'tel'   => erreur_tel($tel),
];

if ($source === 'modale') {
    $autorises = array_slice(SUJETS_CONTACT, 0, 3);       // pas de « Autre demande » dans la fenêtre
    $erreurs['sujet'] = in_array($sujet, $autorises, true) ? '' : 'Veuillez choisir un service.';
    $message = 'Demande de devis rapide pour : ' . $sujet;
} else {
    $erreurs['sujet'] = in_array($sujet, SUJETS_CONTACT, true) ? '' : 'Veuillez choisir un sujet.';
    $n = mb_strlen($message);
    if ($n === 0)       $erreurs['message'] = 'Veuillez écrire votre message.';
    elseif ($n < 20)    $erreurs['message'] = 'Message trop court : 20 caractères minimum.';
    elseif ($n > 500)   $erreurs['message'] = 'Message trop long : 500 caractères maximum.';
    elseif (preg_match_all('~https?://|www\.~i', $message) > 2) $erreurs['message'] = 'Trop de liens dans le message.';
    if (!isset($_POST['rgpd'])) $erreurs['rgpd'] = 'Vous devez accepter pour pouvoir envoyer le formulaire.';
}

$erreurs = array_filter($erreurs);
if ($erreurs) {
    json_reponse(false, 'Veuillez corriger les champs signalés.', ['erreurs' => $erreurs], 422);
}

/* ---------- 3. Enregistrement dans la base ---------- */

$req = base()->prepare(
    'INSERT INTO messages (source, nom, email, tel, sujet, message, ip, navigateur)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
);
$req->execute([
    $source, $nom, $email,
    $tel === '' ? null : chiffres_tel($tel),
    $sujet, $message, ip_client(),
    substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 255),
]);
$id = (int) base()->lastInsertId();
noter_tentative('message');
$_SESSION['t0'] = time();        // le prochain envoi devra, lui aussi, attendre quelques secondes

/* ---------- 4. Envoi de l'e-mail ---------- */

if (envoyer_email($nom, $email, $sujet, $message)) {
    base()->prepare('UPDATE messages SET email_envoye = 1 WHERE id = ?')->execute([$id]);
}

/* ---------- 5. Réponse au JavaScript ---------- */

json_reponse(true, $source === 'modale'
    ? 'Votre demande de devis est enregistrée. Un conseiller Voltia vous recontacte sous 48 heures.'
    : 'Votre message a bien été envoyé. Nous vous répondons sous 48 heures.',
    ['id' => $id]
);


/* ---------- Fonction d'envoi ---------- */

// Envoie l'e-mail avec mail(). Sur un PC local (XAMPP), aucun serveur de messagerie n'est
// configuré : mail() échoue. Le message reste enregistré en base, et l'e-mail est alors
// écrit dans php/logs/emails.log pour pouvoir le montrer.
function envoyer_email(string $nom, string $email, string $sujet, string $message): bool
{
    $objet = "[Voltia] $sujet - $nom";
    $corps = "Nouveau message reçu sur le site Voltia\r\n\r\n"
           . "Nom : $nom\r\nE-mail : $email\r\nSujet : $sujet\r\n\r\n$message\r\n";

    $ok = @mail(
        EMAIL_DESTINATAIRE,
        '=?UTF-8?B?' . base64_encode($objet) . '?=',      // objet encodé : accents autorisés
        $corps,
        [
            'From'         => EMAIL_EXPEDITEUR,
            'Reply-To'     => $email,                      // déjà validé : sans retour à la ligne (anti-injection d'en-têtes)
            'MIME-Version' => '1.0',
            'Content-Type' => 'text/plain; charset=UTF-8',
        ]
    );

    if (!$ok) {
        $dossier = __DIR__ . '/logs';
        if (!is_dir($dossier)) {
            mkdir($dossier, 0755, true);
        }
        $trace = '[' . date('Y-m-d H:i:s') . "] E-mail simulé (mail() indisponible)\r\nÀ : "
               . EMAIL_DESTINATAIRE . "\r\nObjet : $objet\r\n$corps\r\n----\r\n";
        file_put_contents($dossier . '/emails.log', $trace, FILE_APPEND | LOCK_EX);
    }
    return $ok;
}
