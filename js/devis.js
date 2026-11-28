/* ==========================================================
   VOLTIA — devis.js : espace client + devis automatique
   (utilisé uniquement par pages/devis.html)

   Parcours :  1. Compte (inscription / connexion)
               2. Données de l'entreprise
               3. Devis calculé par le serveur et affiché (+ historique)

   Ici, JavaScript ne stocke plus rien dans le navigateur : il envoie les formulaires
   à PHP avec fetch() (auth.php et devis.php) et affiche ce que PHP répond.
     - les comptes et les devis sont enregistrés dans MySQL ;
     - le mot de passe est haché par PHP (password_hash) ;
     - le prix du devis est calculé par PHP, pas modifiable depuis le navigateur.

   Sommaire
   0. Outils
   1. Mot de passe (affichage, force)
   2. Affichage du devis et historique
   3. Navigation entre les étapes
   4. Compte : inscription, connexion, déconnexion
   5. Formulaire entreprise
   6. Démarrage
   ========================================================== */
(() => {
  "use strict";

  const V = window.Voltia;          // outils partagés fournis par script.js
  const app = document.querySelector("#devis-app");
  if (!V || !app) return;

  const $  = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));


  /* ==========================================================
     0. OUTILS
     ========================================================== */
  let utilisateur = null;     // { nom, email } tant qu'une session PHP est ouverte
  let historique = [];        // les derniers devis, envoyés par PHP

  // Protège le HTML : un nom d'entreprise comme <script> ne doit jamais s'exécuter
  const esc = (texte) => String(texte).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));

  const nombre = (n) => V.nbsp(Math.round(n).toLocaleString("fr-FR"));
  const montant = (n) => `${nombre(n)} TND`;
  const dateFr = (d) => new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });

  const SECTEURS = {
    hotel: "Hôtellerie et restauration",
    industrie: "Industrie",
    commerce: "Commerce et grande distribution",
    bureaux: "Bureaux et services",
    sante: "Santé",
    autre: "Autre"
  };


  /* ==========================================================
     1. MOT DE PASSE
     ========================================================== */
  // Boutons « Afficher / Masquer »
  function initAffichageMotDePasse() {
    $$(".pw-toggle").forEach((bouton) => {
      const champ = bouton.parentElement.querySelector("input");
      bouton.addEventListener("click", () => {
        const visible = champ.type === "password";
        champ.type = visible ? "text" : "password";
        bouton.textContent = visible ? "Masquer" : "Afficher";
        bouton.setAttribute("aria-pressed", String(visible));
        bouton.setAttribute("aria-label", visible ? "Masquer le mot de passe" : "Afficher le mot de passe");
      });
    });
  }

  // Jauge de force : 0 (vide) à 4 (excellent)
  function forceMotDePasse(mdp) {
    if (!mdp) return 0;
    let score = 0;
    if (mdp.length >= 8) score++;
    if (mdp.length >= 12) score++;
    if (/[a-z]/.test(mdp) && /[A-Z]/.test(mdp) && /\d/.test(mdp)) score++;
    if (/[^A-Za-z0-9]/.test(mdp)) score++;
    return score;
  }

  function initJaugeForce() {
    const champ = $("#s-mdp");
    const jauge = $(".strength span");
    const texte = $("#force-texte");
    if (!champ || !jauge) return;
    const libelles = ["8 caractères minimum, avec majuscule, minuscule et chiffre.", "Faible", "Moyen", "Bon", "Excellent"];

    champ.addEventListener("input", () => {
      const niveau = forceMotDePasse(champ.value);
      jauge.style.width = `${niveau * 25}%`;
      jauge.dataset.niveau = String(niveau);
      texte.textContent = niveau ? `Force du mot de passe : ${libelles[niveau]}` : libelles[0];
    });
  }


  /* ==========================================================
     2. AFFICHAGE DU DEVIS ET HISTORIQUE
     Le devis arrive tout calculé de PHP (devis.php) : on l'affiche seulement.
     ========================================================== */
  let devisAffiche = null;

  function afficherDevis(devis) {
    devisAffiche = devis;
    const r = devis.resultat;
    const e = devis.entreprise;
    const nomSecteur = SECTEURS[e.secteur] || SECTEURS.autre;
    const validite = new Date(devis.creeLe);
    validite.setDate(validite.getDate() + 30);

    const lignes = r.lignes.map((l) => `
      <tr>
        <td><strong>${esc(l.libelle)}</strong></td>
        <td>${esc(l.detail)}</td>
        <td>${l.frequence === "mensuel" ? "Par mois" : "Une fois"}</td>
        <td class="num">${montant(l.ht)}</td>
      </tr>`).join("");

    const gain = r.gainNetAnnee1 >= 0
      ? `Gain net estimé la première année : <strong>${montant(r.gainNetAnnee1)}</strong> (hors taxes).`
      : `Sur la première année, l'investissement dépasse l'économie estimée de <strong>${montant(-r.gainNetAnnee1)}</strong> (hors taxes) : il devient rentable ensuite.`;

    let retour;
    if (r.retourMois === 0) retour = "Immédiat";
    else if (r.retourMois === null) retour = "Non rentable";
    else retour = `${r.retourMois} mois`;

    const conseilRetour = r.retourMois === null
      ? `<p class="quote-alert">Avec ces services, l'abonnement mensuel (${montant(r.mensuelHT)}) dépasse l'économie estimée. Essayez l'audit seul ou contactez un conseiller.</p>`
      : "";

    const pctApres = e.facture > 0 ? Math.round((r.factureApres / e.facture) * 100) : 100;

    $("#devis-contenu").innerHTML = `
      <header class="quote-head">
        <div>
          <p class="eyebrow">Devis</p>
          <h2 class="quote-title">N° ${esc(devis.id)}</h2>
        </div>
        <p class="quote-meta">Émis le ${dateFr(devis.creeLe)}<br>Valable jusqu'au ${dateFr(validite)}</p>
      </header>

      <div class="quote-parties">
        <div>
          <h3>Voltia</h3>
          <p>Énergie intelligente<br>Sousse, Tunisie (adresse fictive)<br>contact@voltia.example</p>
        </div>
        <div>
          <h3>Client</h3>
          <p><strong>${esc(e.nom)}</strong><br>${esc(nomSecteur)}<br>${e.sites} site${e.sites > 1 ? "s" : ""} · ${nombre(e.surface)} m²<br>${esc(devis.client.nom)} · ${esc(devis.client.email)}</p>
        </div>
      </div>

      <div class="table-wrap">
        <table class="quote-table">
          <caption class="visually-hidden">Détail du devis</caption>
          <thead>
            <tr><th scope="col">Désignation</th><th scope="col">Calcul</th><th scope="col">Fréquence</th><th scope="col" class="num">Montant HT</th></tr>
          </thead>
          <tbody>${lignes}</tbody>
        </table>
      </div>

      <dl class="quote-totals">
        <div><dt>Total ponctuel HT</dt><dd>${montant(r.uniqueHT)}</dd></div>
        <div><dt>Abonnement mensuel HT</dt><dd>${montant(r.mensuelHT)}</dd></div>
        <div><dt>Total première année HT</dt><dd>${montant(r.annee1HT)}</dd></div>
        <div><dt>TVA (19 %)</dt><dd>${montant(r.tva)}</dd></div>
        <div class="grand-total"><dt>Total première année TTC</dt><dd>${montant(r.annee1TTC)}</dd></div>
      </dl>

      <section class="savings" aria-labelledby="titre-economies">
        <h3 id="titre-economies">Estimation de vos économies</h3>
        <div class="savings-grid">
          <div><span class="big">${montant(r.economieMensuelle)}</span><span>économisés par mois</span></div>
          <div><span class="big">${montant(r.economieAnnuelle)}</span><span>économisés par an</span></div>
          <div><span class="big">${retour}</span><span>pour amortir l'investissement</span></div>
        </div>

        <div class="compare" role="img" aria-label="Facture mensuelle : ${montant(e.facture)} aujourd'hui, ${montant(r.factureApres)} après Voltia">
          <div class="bar-row">
            <span>Aujourd'hui</span>
            <div class="bar"><i data-largeur="100"></i></div>
            <b>${montant(e.facture)}</b>
          </div>
          <div class="bar-row after">
            <span>Avec Voltia</span>
            <div class="bar"><i data-largeur="${pctApres}"></i></div>
            <b>${montant(r.factureApres)}</b>
          </div>
        </div>

        <p>${gain}</p>
        ${conseilRetour}
      </section>

      <p class="quote-note">Estimation indicative et fictive, calculée à partir de moyennes sectorielles (${Math.round(r.potentiel * 100)} % de potentiel d'économie pour votre secteur). Un audit confirmera les chiffres réels.</p>`;

    // Les barres se remplissent avec une transition (CSS) après l'affichage
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      $$("#devis-contenu .bar i").forEach((barre) => { barre.style.width = `${barre.dataset.largeur}%`; });
    }));

    afficherHistorique();
  }

  function afficherHistorique() {
    const boite = $("#historique");
    const liste = $("#historique-liste");
    if (!utilisateur) { boite.hidden = true; return; }

    boite.hidden = historique.length === 0;
    liste.innerHTML = historique.map((d) => `
      <li>
        <span><strong>${esc(d.id)}</strong> · ${esc(d.entreprise.nom)}<br>
          <span class="who">${dateFr(d.creeLe)} · ${montant(d.resultat.annee1TTC)} TTC</span></span>
        <span class="history-actions">
          <button class="btn btn-outline btn-small" type="button" data-action="voir" data-id="${esc(d.id)}">Afficher</button>
          <button class="link-danger" type="button" data-action="supprimer" data-id="${esc(d.id)}" aria-label="Supprimer le devis ${esc(d.id)}">Supprimer</button>
        </span>
      </li>`).join("");
  }

  function initHistorique() {
    $("#historique-liste").addEventListener("click", async (e) => {
      const bouton = e.target.closest("button[data-action]");
      if (!bouton || !utilisateur) return;

      if (bouton.dataset.action === "voir") {
        const devis = historique.find((d) => d.id === bouton.dataset.id);
        if (devis) { afficherDevis(devis); window.scrollTo({ top: 0, behavior: V.reduceMotion ? "auto" : "smooth" }); }
      } else {
        const reponse = await V.appelPHP("devis.php", { action: "supprimer", numero: bouton.dataset.id });
        if (reponse.ok) { historique = reponse.historique; afficherHistorique(); }
      }
    });

    $("#btn-imprimer").addEventListener("click", () => {
      // Le nom du fichier PDF proposé par le navigateur reprend le titre de la page
      const titre = document.title;
      if (devisAffiche) document.title = `Devis ${devisAffiche.id}`;
      window.print();
      document.title = titre;
    });
    $("#btn-modifier").addEventListener("click", () => aller(1));
  }


  /* ==========================================================
     3. NAVIGATION ENTRE LES ÉTAPES
     ========================================================== */
  const panneaux = [$("#etape-compte"), $("#etape-entreprise"), $("#etape-devis")];
  const etapes = $$(".stepper li");

  function aller(numero) {
    panneaux.forEach((p, i) => { p.hidden = i !== numero; });
    etapes.forEach((li, i) => {
      li.classList.toggle("is-done", i < numero);
      li.classList.toggle("is-current", i === numero);
      if (i === numero) li.setAttribute("aria-current", "step");
      else li.removeAttribute("aria-current");
    });
    $("#userbar").hidden = !(utilisateur && numero > 0);

    window.scrollTo({ top: 0, behavior: V.reduceMotion ? "auto" : "smooth" });
    const titre = $("h2", panneaux[numero]);
    if (titre) titre.focus({ preventScroll: true });
  }

  function message(texte) {
    $("#message-etape").textContent = texte;
  }


  /* ==========================================================
     4. COMPTE : INSCRIPTION, CONNEXION, DÉCONNEXION
     ========================================================== */
  function ouvrirSession(compte) {
    utilisateur = compte;
    $("#user-nom").textContent = compte.nom;
    $("#user-email").textContent = compte.email;
  }

  // Récupère auprès de PHP les derniers devis de l'utilisateur connecté
  async function chargerHistorique() {
    const reponse = await V.appelPHP("devis.php", { action: "liste" });
    historique = reponse.ok ? reponse.historique : [];
    return historique;
  }

  // Onglets « Créer un compte » / « Se connecter »
  function initOnglets() {
    const onglets = $$(".tab");
    const formulaires = [$("#panneau-inscription"), $("#panneau-connexion")];

    function choisir(index) {
      onglets.forEach((tab, i) => {
        tab.classList.toggle("is-active", i === index);
        tab.setAttribute("aria-selected", String(i === index));
        tab.tabIndex = i === index ? 0 : -1;
      });
      formulaires.forEach((f, i) => { f.hidden = i !== index; });
    }

    onglets.forEach((tab, i) => {
      tab.addEventListener("click", () => choisir(i));
      tab.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        const suivant = (i + (e.key === "ArrowRight" ? 1 : -1) + onglets.length) % onglets.length;
        choisir(suivant);
        onglets[suivant].focus();
      });
    });
  }

  function initComptes() {
    const inscription = V.configurerFormulaire($("#form-inscription"), {
      onValid: async (d) => {
        const reponse = await V.appelPHP("auth.php", { action: "inscription", ...d });
        if (!reponse.ok) { inscription.erreursServeur(reponse); return; }

        ouvrirSession(reponse.utilisateur);
        historique = [];
        inscription.reinitialiser();
        message(`Bienvenue ${reponse.utilisateur.nom.split(/\s+/)[0]} ! Votre compte est créé. Décrivez maintenant votre entreprise.`);
        aller(1);
      }
    });

    const connexion = V.configurerFormulaire($("#form-connexion"), {
      onValid: async (d) => {
        const reponse = await V.appelPHP("auth.php", { action: "connexion", ...d });
        if (!reponse.ok) { connexion.erreursServeur(reponse); return; }

        ouvrirSession(reponse.utilisateur);
        connexion.reinitialiser();
        message(`Content de vous revoir ${reponse.utilisateur.nom.split(/\s+/)[0]} !`);
        await chargerHistorique();
        preremplirEntreprise();
        aller(1);
      }
    });

    $("#deconnexion").addEventListener("click", async () => {
      await V.appelPHP("auth.php", { action: "deconnexion" });
      utilisateur = null;
      historique = [];
      devisAffiche = null;
      $("#devis-contenu").replaceChildren();
      entreprise.reinitialiser();
      aller(0);
    });
  }


  /* ==========================================================
     5. FORMULAIRE ENTREPRISE
     ========================================================== */
  let entreprise = null;

  // Reprend les données du dernier devis pour éviter de tout retaper
  function preremplirEntreprise() {
    const dernier = historique[0];
    if (!dernier) return;
    const e = dernier.entreprise;
    $("#e-nom").value = e.nom;
    $("#e-secteur").value = e.secteur;
    $("#e-sites").value = e.sites;
    $("#e-surface").value = e.surface;
    $("#e-facture").value = e.facture;
    $('[name="svc_audit"]').checked = e.services.audit;
    $('[name="svc_suivi"]').checked = e.services.suivi;
    $('[name="svc_conseil"]').checked = e.services.conseil;
  }

  function initEntreprise() {
    const form = $("#form-entreprise");
    const erreurServices = $("#services-erreur");

    entreprise = V.configurerFormulaire(form, {
      onValid: async (d) => {
        // Règle sur un groupe de cases à cocher : au moins un service
        if (!d.svc_audit && !d.svc_suivi && !d.svc_conseil) {
          erreurServices.textContent = "Choisissez au moins un service.";
          erreurServices.hidden = false;
          $('[name="svc_audit"]').focus();
          return;
        }
        erreurServices.hidden = true;

        // PHP vérifie les données, calcule le devis et l'enregistre dans MySQL
        const reponse = await V.appelPHP("devis.php", { action: "calculer", ...d });

        if (reponse.code === "session") {            // session PHP expirée
          utilisateur = null;
          aller(0);
          return;
        }
        if (!reponse.ok) {
          entreprise.erreursServeur(reponse);
          if (reponse.erreurs && reponse.erreurs.svc_audit) {
            erreurServices.textContent = reponse.erreurs.svc_audit;
            erreurServices.hidden = false;
          }
          return;
        }

        historique = reponse.historique;
        afficherDevis(reponse.devis);
        aller(2);
      }
    });

    // L'erreur de groupe disparaît dès qu'on coche un service
    $$('input[type="checkbox"][name^="svc_"]', form).forEach((c) => {
      c.addEventListener("change", () => { erreurServices.hidden = true; });
    });
  }


  /* ==========================================================
     6. DÉMARRAGE
     ========================================================== */
  initAffichageMotDePasse();
  initJaugeForce();
  initOnglets();
  initComptes();
  initEntreprise();
  initHistorique();

  // La session PHP est-elle encore ouverte (rechargement de la page) ? On le demande à PHP.
  (async () => {
    const reponse = await V.appelPHP("auth.php", { action: "moi" });
    if (!reponse.ok || !reponse.utilisateur) return;

    ouvrirSession(reponse.utilisateur);
    await chargerHistorique();
    preremplirEntreprise();
    message(`Bonjour ${reponse.utilisateur.nom.split(/\s+/)[0]}, vous êtes connecté. Complétez les données de votre entreprise.`);
    aller(1);
    window.scrollTo(0, 0);
  })();
})();
