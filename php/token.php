<?php
require __DIR__ . '/outils.php';
mode_json();

$jeton = jeton_csrf();
$_SESSION['t0'] = time();

json_reponse(true, 'Jeton créé.', ['token' => $jeton]);
