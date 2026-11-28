/* ==========================================================
   VOLTIA — script.js (JavaScript sans bibliothèque)

   Sommaire
   0. Outils
   0b. Communication JS ↔ PHP (fetch, jeton, suivi des clics)
   1. Menu dynamique ........ OBLIGATOIRE 1 (+ barre de progression,
                              lien actif, bouton « retour en haut »)
   2. Apparition au scroll .. BONUS 1
   3. Compteurs animés ...... BONUS 2
   4. Carrousel ............. OBLIGATOIRE 2
   5. Validation formulaires  OBLIGATOIRE 3
   6. Fenêtre modale ........ OBLIGATOIRE 4
   7. Démarrage
   ========================================================== */
(() => {
  "use strict";

  // Ce fichier (js/script.js) sert de repère pour retrouver le dossier php/,
  // que l'on soit sur index.html ou sur une page du dossier pages/.
  const SCRIPT = document.currentScript || document.querySelector('script[src$="js/script.js"]');
  const PHP = new URL("../php/", SCRIPT.src).href;

  /* ---------- 0. Outils ---------- */
  const $  = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  // L'utilisateur a demandé moins d'animations ? On les coupe.
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Remplace les espaces par des espaces insécables (« 30 % » ne se coupe pas)
  const nbsp = (texte) => texte.replace(/ /g, " ");


  /* ==========================================================
     0b. COMMUNICATION JS ↔ PHP
     - jeton()      : demande à PHP un jeton secret (protection CSRF) ; appelé dès
                      l'ouverture de la page, ce qui lance aussi le chronomètre anti-spam
     - appelPHP()   : envoie des données à un script PHP avec fetch() et renvoie
                      sa réponse JSON : { ok: true/false, message: "...", ... }
     - suivreClics(): compte côté serveur les clics sur les éléments data-track
     ========================================================== */
  let promesseJeton = null;

  function jeton(renouveler = false) {
    if (!promesseJeton || renouveler) {
      promesseJeton = fetch(PHP + "token.php", { credentials: "same-origin" })
        .then((reponse) => reponse.json())
        .then((json) => json.token);
      promesseJeton.catch(() => { promesseJeton = null; });   // serveur éteint : on réessaiera
    }
    return promesseJeton;
  }

  // donnees : un objet { champ: valeur } ou un FormData. Ne lève jamais d'erreur : en cas de panne, on renvoie ok:false.
  async function appelPHP(fichier, donnees = {}, essai = 0) {
    try {
      const corps = donnees instanceof FormData ? donnees : new FormData();
      if (!(donnees instanceof FormData)) Object.entries(donnees).forEach(([cle, valeur]) => corps.append(cle, valeur));
      corps.set("csrf", await jeton());

      const reponse = await fetch(PHP + fichier, { method: "POST", body: corps, credentials: "same-origin" });
      const json = await reponse.json();

      // Session PHP expirée : on récupère un nouveau jeton et on retente une seule fois
      if (json.code === "csrf" && essai === 0) {
        await jeton(true);
        return appelPHP(fichier, donnees, 1);
      }
      return json;
    } catch (erreur) {
      return { ok: false, message: "Serveur injoignable. Vérifiez qu'Apache et MySQL sont démarrés et que le site est ouvert avec http://localhost/ (pas en double-cliquant sur le fichier)." };
    }
  }

  // Un clic sur un élément portant data-track="nom" est envoyé à php/clic.php.
  // sendBeacon continue même si le clic change de page (lien vers devis.html par exemple).
  function suivreClics() {
    document.addEventListener("click", (e) => {
      const cible = e.target.closest("[data-track]");
      if (!cible) return;
      const donnees = new FormData();
      donnees.append("nom", cible.dataset.track);
      const parti = navigator.sendBeacon && navigator.sendBeacon(PHP + "clic.php", donnees);
      if (!parti) fetch(PHP + "clic.php", { method: "POST", body: donnees, keepalive: true }).catch(() => {});
    });
  }


  /* ==========================================================
     1. MENU DYNAMIQUE
     - se cache quand on descend, réapparaît quand on remonte
     - ombre + fond plus opaque dès qu'on a quitté le haut de page
     - barre de progression de lecture
     - lien du menu « actif » selon la section visible
     - bouton « retour en haut »
     ========================================================== */
  function initMenu() {
    const header = $(".site-header");
    if (!header) return;

    const barre = $(".scroll-progress span");
    const retourHaut = $(".to-top");
    const SEUIL = 8;           // mouvement minimal (px) pour réagir
    let dernierY = window.scrollY;
    let enAttente = false;

    const montrer = () => header.classList.remove("is-hidden");
    const cacher = () => {
      // On ne cache pas le menu si on le parcourt au clavier
      if (!header.querySelector(":focus-visible")) header.classList.add("is-hidden");
    };

    function mettreAJour() {
      enAttente = false;
      const y = Math.max(0, window.scrollY);
      const max = document.documentElement.scrollHeight - window.innerHeight;

      header.classList.toggle("is-scrolled", y > 10);
      if (barre) barre.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
      if (retourHaut) retourHaut.classList.toggle("is-visible", y > 600);

      if (y <= 80) {                       // tout en haut : toujours visible
        montrer();
        dernierY = y;
        return;
      }
      if (Math.abs(y - dernierY) <= SEUIL) return;   // mouvement trop petit
      if (y > dernierY) cacher(); else montrer();     // descente / remontée
      dernierY = y;
    }

    // requestAnimationFrame : au plus un calcul par image affichée
    window.addEventListener("scroll", () => {
      if (!enAttente) {
        enAttente = true;
        window.requestAnimationFrame(mettreAJour);
      }
    }, { passive: true });

    header.addEventListener("focusin", montrer);
    mettreAJour();

    /* --- Lien actif (scrollspy) --- */
    const liens = $$('.main-nav a[href^="#"]');
    const sections = $$("main section[id]");
    if (!liens.length || !("IntersectionObserver" in window)) return;

    const observateur = new IntersectionObserver((entrees) => {
      entrees.forEach((entree) => {
        if (!entree.isIntersecting) return;
        liens.forEach((lien) => {
          const actif = lien.hash === `#${entree.target.id}`;
          lien.classList.toggle("is-active", actif);
          if (actif) lien.setAttribute("aria-current", "true");
          else lien.removeAttribute("aria-current");
        });
      });
    }, { rootMargin: "-40% 0px -55% 0px" });   // bande fine au milieu de l'écran

    sections.forEach((section) => observateur.observe(section));
  }


  /* ==========================================================
     2. APPARITION AU SCROLL (reveal) — BONUS
     Les éléments .reveal sont invisibles (CSS) puis reçoivent la
     classe .is-visible quand ils entrent dans l'écran.
     ========================================================== */
  function initReveal() {
    const elements = $$(".reveal");
    if (!elements.length) return;

    // Pas d'animation possible : on affiche tout simplement.
    if (reduceMotion || !("IntersectionObserver" in window)) {
      elements.forEach((el) => el.classList.add("is-visible"));
      return;
    }

    const observateur = new IntersectionObserver((entrees) => {
      entrees.forEach((entree) => {
        if (!entree.isIntersecting) return;
        const el = entree.target;
        el.classList.add("is-visible");
        observateur.unobserve(el);            // une seule fois

        // Une fois l'animation finie, on retire les classes : le survol
        // des cartes retrouve alors sa transition normale.
        window.setTimeout(() => el.classList.remove("reveal", "is-visible"), 1300);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });

    elements.forEach((el) => observateur.observe(el));
  }


  /* ==========================================================
     3. COMPTEURS ANIMÉS — BONUS
     <span data-count="120" data-suffix="+">120+</span>
     Attributs : data-count (cible), data-prefix, data-suffix,
     data-decimals. Le HTML contient déjà la valeur finale : sans
     JavaScript, la page reste correcte.
     ========================================================== */
  function initCompteurs() {
    const compteurs = $$("[data-count]");
    if (!compteurs.length || reduceMotion || !("IntersectionObserver" in window)) return;

    const formater = (el, n) => {
      const d = Number(el.dataset.decimals || 0);
      const nombre = n.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
      return nbsp((el.dataset.prefix || "") + nombre + (el.dataset.suffix || ""));
    };

    function animer(el) {
      const cible = Number(el.dataset.count);
      const duree = 1800;
      const debut = performance.now();

      function image(maintenant) {
        const p = Math.min(1, (maintenant - debut) / duree);
        const adouci = 1 - Math.pow(1 - p, 3);           // « easeOutCubic » : ralentit à la fin
        el.textContent = formater(el, p < 1 ? cible * adouci : cible);
        if (p < 1) window.requestAnimationFrame(image);
      }
      window.requestAnimationFrame(image);
    }

    compteurs.forEach((el) => { el.textContent = formater(el, 0); });

    const observateur = new IntersectionObserver((entrees) => {
      entrees.forEach((entree) => {
        if (!entree.isIntersecting) return;
        animer(entree.target);
        observateur.unobserve(entree.target);
      });
    }, { threshold: 0.6 });

    compteurs.forEach((el) => observateur.observe(el));
  }


  /* ==========================================================
     4. CARROUSEL DE TÉMOIGNAGES
     - transition fluide (CSS : translateX + fondu)
     - boutons, points, clavier (← →), balayage tactile
     - lecture automatique, en pause au survol / focus / onglet caché
     - bouton Pause/Lecture (accessibilité)
     ========================================================== */
  function initCarrousel() {
    const racine = $(".carousel");
    if (!racine) return;

    const piste = $(".carousel-track", racine);
    const vue = $(".carousel-viewport", racine);
    const slides = $$(".slide", piste);
    const btnPrec = $('[data-carousel="prev"]', racine);
    const btnSuiv = $('[data-carousel="next"]', racine);
    const btnLecture = $('[data-carousel="toggle"]', racine);
    const boitePoints = $(".carousel-dots", racine);
    const DELAI = 6000;

    let index = 0;
    let lecture = !reduceMotion;     // lecture auto désactivée si mouvement réduit
    let survol = false;
    let focus = false;
    let visible = true;              // le carrousel est-il à l'écran ?
    let minuteur = null;

    // Création des points de navigation
    const points = slides.map((_, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "carousel-dot";
      b.setAttribute("aria-label", `Afficher le témoignage ${i + 1} sur ${slides.length}`);
      b.addEventListener("click", () => { aller(i); demarrer(); });
      boitePoints.append(b);
      return b;
    });

    function aller(i) {
      index = (i + slides.length) % slides.length;           // boucle infinie
      piste.style.transform = `translateX(-${index * 100}%)`;

      slides.forEach((slide, k) => {
        const actif = k === index;
        slide.classList.toggle("is-active", actif);
        slide.setAttribute("aria-hidden", String(!actif));
        slide.inert = !actif;                                // inaccessible au clavier si masquée
      });
      points.forEach((point, k) => {
        point.classList.toggle("is-active", k === index);
        if (k === index) point.setAttribute("aria-current", "true");
        else point.removeAttribute("aria-current");
      });
    }

    function arreter() {
      window.clearInterval(minuteur);
      minuteur = null;
    }

    function demarrer() {
      arreter();
      if (lecture && visible && !survol && !focus && !document.hidden) {
        minuteur = window.setInterval(() => aller(index + 1), DELAI);
      }
    }

    function majBoutonLecture() {
      btnLecture.textContent = lecture ? "❚❚" : "▶";
      btnLecture.setAttribute("aria-label", lecture ? "Mettre le défilement en pause" : "Lancer le défilement automatique");
      // Si le défilement est automatique, on évite d'annoncer chaque changement
      piste.setAttribute("aria-live", lecture ? "off" : "polite");
    }

    btnPrec.addEventListener("click", () => { aller(index - 1); demarrer(); });
    btnSuiv.addEventListener("click", () => { aller(index + 1); demarrer(); });
    btnLecture.addEventListener("click", () => { lecture = !lecture; majBoutonLecture(); demarrer(); });

    racine.addEventListener("mouseenter", () => { survol = true; arreter(); });
    racine.addEventListener("mouseleave", () => { survol = false; demarrer(); });
    racine.addEventListener("focusin", () => { focus = true; arreter(); });
    racine.addEventListener("focusout", (e) => {
      if (!racine.contains(e.relatedTarget)) { focus = false; demarrer(); }
    });
    document.addEventListener("visibilitychange", demarrer);

    // Pas de défilement automatique tant que le carrousel n'est pas visible
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([entree]) => {
        visible = entree.isIntersecting;
        demarrer();
      }, { threshold: 0.3 }).observe(racine);
    }

    // Clavier : flèches gauche / droite
    racine.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") { aller(index - 1); demarrer(); }
      if (e.key === "ArrowRight") { aller(index + 1); demarrer(); }
    });

    // Balayage tactile / souris
    let departX = null;
    vue.addEventListener("pointerdown", (e) => { departX = e.clientX; });
    vue.addEventListener("pointerup", (e) => {
      if (departX === null) return;
      const dx = e.clientX - departX;
      departX = null;
      if (Math.abs(dx) > 50) { aller(index + (dx < 0 ? 1 : -1)); demarrer(); }
    });
    vue.addEventListener("pointercancel", () => { departX = null; });

    majBoutonLecture();
    aller(0);
    demarrer();
  }


  /* ==========================================================
     5. VALIDATION AVANCÉE DES FORMULAIRES
     Une seule fonction (configurerFormulaire) sert au formulaire
     de contact ET au formulaire de la fenêtre modale.

     Fonctionnement :
     - messages d'erreur personnalisés, par champ
     - vérification quand on quitte un champ, puis en direct
     - compteur de caractères pour le message
     - suggestion en cas de faute de frappe dans l'e-mail
     - numéro de téléphone tunisien vérifié et mis en forme
     - résumé des erreurs + focus sur le premier champ invalide
     - champ « piège » (honeypot) contre les robots
     - envoi au serveur PHP avec fetch(), état de chargement,
       affichage des erreurs renvoyées par PHP
     ========================================================== */
  const FAUTES_EMAIL = {
    "gmial.com": "gmail.com", "gmal.com": "gmail.com", "gamil.com": "gmail.com",
    "gmail.con": "gmail.com", "hotmial.com": "hotmail.com", "hotmail.con": "hotmail.com",
    "yahho.fr": "yahoo.fr", "yaho.fr": "yahoo.fr", "outlok.com": "outlook.com"
  };

  // Chaque règle reçoit la valeur (texte nettoyé) et renvoie un message d'erreur, ou "" si c'est valide.
  const regles = {
    nom: (v) => {
      if (!v) return "Veuillez saisir votre nom.";
      if (v.length < 2) return "Le nom doit contenir au moins 2 caractères.";
      if (!/^[\p{L}][\p{L}\s'’.-]*$/u.test(v)) return "Le nom ne peut contenir que des lettres, espaces, apostrophes ou tirets.";
      return "";
    },
    email: (v) => {
      if (!v) return "Veuillez saisir votre adresse e-mail.";
      const valide = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(v)
        && !v.includes("..") && !v.startsWith(".") && !v.split("@")[0].endsWith(".");
      return valide ? "" : "Adresse e-mail invalide (exemple : nom@entreprise.com).";
    },
    tel: (v) => {                       // facultatif
      if (!v) return "";
      let chiffres = v.replace(/[\s.()-]/g, "");
      if (!/^\+?\d+$/.test(chiffres)) return "Le numéro ne doit contenir que des chiffres.";
      chiffres = chiffres.replace(/^(\+|00)216/, "");
      return /^[2-9]\d{7}$/.test(chiffres) ? "" : "Numéro tunisien invalide : 8 chiffres attendus (ex. 98 123 456).";
    },
    sujet: (v) => (v ? "" : "Veuillez choisir un sujet."),
    message: (v) => {
      if (!v) return "Veuillez écrire votre message.";
      if (v.length < 20) return `Message trop court : encore ${20 - v.length} caractère(s) minimum.`;
      return "";
    },
    rgpd: (coche) => (coche ? "" : "Vous devez accepter pour pouvoir envoyer le formulaire."),

    /* --- Règles ajoutées pour l'espace client et le devis automatique --- */
    mdp: (v) => {
      if (!v) return "Veuillez choisir un mot de passe.";
      const manque = [];
      if (v.length < 8) manque.push("8 caractères");
      if (!/[a-z]/.test(v)) manque.push("une minuscule");
      if (!/[A-Z]/.test(v)) manque.push("une majuscule");
      if (!/\d/.test(v)) manque.push("un chiffre");
      return manque.length ? `Le mot de passe doit contenir au moins : ${manque.join(", ")}.` : "";
    },
    // Le 2ᵉ paramètre est le champ lui-même : on s'en sert pour lire le champ « mdp » du même formulaire
    mdp2: (v, champ) => (v === champ.form.elements.mdp.value ? "" : "Les deux mots de passe ne sont pas identiques."),
    mdpConnexion: (v) => (v ? "" : "Veuillez saisir votre mot de passe."),
    entreprise: (v) => {
      if (!v) return "Veuillez saisir le nom de l'entreprise.";
      return v.length < 2 || v.length > 60 ? "Le nom doit contenir entre 2 et 60 caractères." : "";
    },
    secteur: (v) => (v ? "" : "Veuillez choisir votre secteur d'activité."),
    sites: (v) => {
      if (!v) return "Indiquez le nombre de sites.";
      const n = Number(v);
      return Number.isInteger(n) && n >= 1 && n <= 50 ? "" : "Entre 1 et 50 sites (nombre entier).";
    },
    surface: (v) => {
      if (!v) return "Indiquez la surface totale en m².";
      const n = Number(v);
      return n >= 20 && n <= 100000 ? "" : "La surface doit être comprise entre 20 et 100 000 m².";
    },
    facture: (v) => {
      if (!v) return "Indiquez votre facture d'énergie mensuelle.";
      const n = Number(v);
      return n >= 100 && n <= 1000000 ? "" : "Le montant doit être compris entre 100 et 1 000 000 TND par mois.";
    }
  };

  // Case à cocher → vrai/faux ; mot de passe → tel quel (les espaces comptent) ; reste → texte nettoyé
  const valeurDe = (champ) => {
    if (champ.type === "checkbox") return champ.checked;
    return champ.type === "password" ? champ.value : champ.value.trim();
  };

  /* Options :
       onSuccess(donnees) : appelée quand PHP confirme l'enregistrement (formulaires de contact)
       onValid(donnees)   : si fournie, REMPLACE l'envoi vers contact.php ; elle reçoit les données
                            d'un formulaire entièrement valide (utilisé par la page devis)
     Sans onValid, le formulaire est envoyé au script PHP indiqué par son attribut data-php. */
  function configurerFormulaire(form, { onSuccess, onValid } = {}) {
    form.noValidate = true;     // on remplace les bulles du navigateur par nos messages

    const champs = $$("input, select, textarea", form).filter((c) => regles[c.name]);
    const piege = $(".hp input", form);
    const bouton = $('[type="submit"]', form);
    const succes = form.dataset.success ? $(form.dataset.success) : null;
    const touches = new Set();     // champs déjà « visités »

    // Zone de résumé des erreurs (annoncée par les lecteurs d'écran)
    const resume = document.createElement("p");
    resume.className = "form-summary";
    resume.setAttribute("role", "alert");
    resume.hidden = true;
    form.prepend(resume);

    // Création du message d'erreur de chaque champ
    const erreurs = new Map();
    champs.forEach((champ) => {
      const zone = champ.closest(".field, .consent");
      const p = document.createElement("p");
      p.className = "field-error";
      p.id = `${champ.id}-erreur`;
      p.hidden = true;
      zone.append(p);
      erreurs.set(champ, p);
      champ.setAttribute("aria-describedby", [champ.getAttribute("aria-describedby"), p.id].filter(Boolean).join(" "));

      // Compteur de caractères pour les zones de texte limitées
      if (champ.tagName === "TEXTAREA" && champ.maxLength > 0) {
        const compteur = document.createElement("span");
        compteur.className = "char-count";
        compteur.setAttribute("aria-hidden", "true");
        champ.after(compteur);
        const maj = () => { compteur.textContent = `${champ.value.length} / ${champ.maxLength}`; };
        champ.addEventListener("input", maj);
        form.addEventListener("reset", () => window.setTimeout(maj));
        maj();
      }
    });

    // Met à jour l'apparence d'un champ : message d'erreur (ou "" si tout va bien)
    function afficherChamp(champ, message) {
      const zone = champ.closest(".field, .consent");
      const zoneErreur = erreurs.get(champ);
      const rempli = champ.type === "checkbox" ? champ.checked : champ.value.trim() !== "";

      zone.classList.toggle("is-invalid", Boolean(message));
      zone.classList.toggle("is-valid", !message && rempli);
      champ.setAttribute("aria-invalid", message ? "true" : "false");
      zoneErreur.className = "field-error";
      zoneErreur.replaceChildren();
      zoneErreur.textContent = message;
      zoneErreur.hidden = !message;
    }

    // Vérifie un champ avec nos règles. Renvoie true si valide.
    function verifier(champ) {
      const message = regles[champ.name](valeurDe(champ), champ);
      afficherChamp(champ, message);
      if (message) return false;

      // Valide : on propose peut-être une correction de faute de frappe
      if (champ.name === "email") proposerCorrection(champ, erreurs.get(champ));
      return true;
    }

    function proposerCorrection(champ, zoneErreur) {
      const [local, domaine] = champ.value.trim().toLowerCase().split("@");
      const correction = FAUTES_EMAIL[domaine];
      if (!correction) return;
      const bouton = document.createElement("button");
      bouton.type = "button";
      bouton.className = "suggestion";
      bouton.textContent = `${local}@${correction}`;
      bouton.addEventListener("click", () => {
        champ.value = bouton.textContent;
        verifier(champ);
        champ.focus();
      });
      zoneErreur.className = "field-error is-hint";
      zoneErreur.append("Vouliez-vous dire ", bouton, " ?");
      zoneErreur.hidden = false;
    }

    function nombreErreurs() {
      return champs.filter((c) => regles[c.name](valeurDe(c), c)).length;
    }

    function majResume() {
      if (resume.hidden) return;
      const n = nombreErreurs();
      if (n === 0) resume.hidden = true;
      else resume.textContent = `Le formulaire contient ${n} erreur${n > 1 ? "s" : ""}. Corrigez les champs signalés.`;
    }

    champs.forEach((champ) => {
      // Quand on quitte le champ : première vérification
      champ.addEventListener("blur", () => {
        touches.add(champ);
        verifier(champ);
        // Mise en forme du numéro de téléphone valide : 98 123 456
        if (champ.name === "tel" && champ.value.trim() && !regles.tel(champ.value.trim())) {
          const d = champ.value.replace(/\D/g, "").replace(/^(00)?216/, "");
          champ.value = d.replace(/^(\d{2})(\d{3})(\d{3})$/, "$1 $2 $3");
        }
        majResume();
      });
      // Ensuite : vérification en direct pendant la frappe
      const enDirect = () => {
        if (touches.has(champ)) verifier(champ);
        if (champ.name === "mdp") {                       // la confirmation dépend du mot de passe
          const confirmation = champs.find((c) => c.name === "mdp2");
          if (confirmation && touches.has(confirmation)) verifier(confirmation);
        }
        majResume();
      };
      champ.addEventListener("input", enDirect);
      champ.addEventListener("change", () => { touches.add(champ); verifier(champ); majResume(); });
    });

    function reinitialiser() {
      form.reset();
      touches.clear();
      champs.forEach((champ) => {
        champ.closest(".field, .consent").classList.remove("is-valid", "is-invalid");
        champ.removeAttribute("aria-invalid");
        erreurs.get(champ).hidden = true;
      });
      resume.hidden = true;
      if (bouton) {
        bouton.disabled = false;
        bouton.classList.remove("is-loading");
        bouton.textContent = bouton.dataset.label;
      }
      form.hidden = false;
      if (succes) succes.hidden = true;
    }

    if (bouton) bouton.dataset.label = bouton.textContent;

    // Bouton désactivé + « Envoi en cours… » pendant que la tâche (appel à PHP) s'exécute
    async function occupe(tache) {
      if (!bouton) return tache();
      bouton.disabled = true;
      bouton.classList.add("is-loading");
      bouton.textContent = "Envoi en cours…";
      try {
        await tache();
      } finally {
        bouton.disabled = false;
        bouton.classList.remove("is-loading");
        bouton.textContent = bouton.dataset.label;
      }
    }

    // Affiche l'échec renvoyé par PHP : message général + erreurs champ par champ
    function erreursServeur(reponse) {
      let premier = null;
      Object.entries(reponse.erreurs || {}).forEach(([nom, message]) => {
        const champ = champs.find((c) => c.name === nom);
        if (!champ) return;
        touches.add(champ);
        afficherChamp(champ, message);
        if (!premier) premier = champ;
      });
      afficherErreur(reponse.message || "Une erreur est survenue. Réessayez.");
      if (premier) premier.focus();
    }

    form.addEventListener("submit", async (e) => {
      e.preventDefault();

      // Les robots remplissent le champ caché : on fait semblant que tout va bien
      if (piege && piege.value) return;

      let premierInvalide = null;
      champs.forEach((champ) => {
        touches.add(champ);
        if (!verifier(champ) && !premierInvalide) premierInvalide = champ;
      });

      if (premierInvalide) {
        resume.hidden = false;
        majResume();
        premierInvalide.focus();
        return;
      }

      // Formulaire avec traitement personnalisé (page devis) : on lui passe les données
      if (onValid) {
        const valeurs = Object.fromEntries(new FormData(form));
        delete valeurs.website;
        await occupe(() => onValid(valeurs));
        return;
      }

      // Envoi au serveur : fetch() vers le script PHP, qui répond en JSON
      await occupe(async () => {
        const envoi = new FormData(form);
        const reponse = await appelPHP(form.dataset.php, envoi);
        if (!reponse.ok) { erreursServeur(reponse); return; }

        const donnees = Object.fromEntries(envoi);
        const prenom = (donnees.nom || "").split(/\s+/)[0];
        if (succes) {
          const cible = $("[data-name]", succes);
          if (cible) cible.textContent = prenom;
          const texte = $("[data-message]", succes);
          if (texte) texte.textContent = nbsp(reponse.message);     // le message de confirmation vient de PHP
          form.hidden = true;
          succes.hidden = false;
          succes.focus();
        }
        jeton(true);                      // nouveau jeton (et nouveau chronomètre) pour un éventuel 2e envoi
        if (onSuccess) onSuccess(donnees);
      });
    });

    // Bouton « Envoyer un autre message » du panneau de succès
    if (succes) {
      $$("[data-form-reset]", succes).forEach((b) => b.addEventListener("click", () => {
        reinitialiser();
        if (champs[0]) champs[0].focus();
      }));
    }

    // Affiche un message d'erreur général (ex. : « Mot de passe incorrect »)
    function afficherErreur(message) {
      resume.textContent = message;
      resume.hidden = false;
    }

    return { reinitialiser, afficherErreur, erreursServeur };
  }


  /* ==========================================================
     6. FENÊTRE MODALE (call-to-action)
     Utilise la balise native <dialog> : elle gère déjà le blocage
     du clavier à l'intérieur, la touche Échap et le fond assombri.
     On ajoute : animation de sortie, clic sur le fond, blocage du
     défilement de la page, remise à zéro du formulaire.
     ========================================================== */
  function initModale(formDevis) {
    const dialogue = $("#modal-devis");
    if (!dialogue) return;

    let fermeture = false;
    let appuiSurFond = false;

    function ouvrir() {
      if (dialogue.open) return;
      if (typeof dialogue.showModal === "function") dialogue.showModal();
      else dialogue.setAttribute("open", "");           // anciens navigateurs
      document.body.classList.add("no-scroll");
      const premier = $("input:not(.hp)", dialogue);
      if (premier && !$("form", dialogue).hidden) premier.focus();
    }

    function fermer() {
      if (!dialogue.open || fermeture) return;
      fermeture = true;
      dialogue.classList.add("is-closing");
      const fin = () => {
        dialogue.classList.remove("is-closing");
        if (typeof dialogue.close === "function") dialogue.close();
        else dialogue.removeAttribute("open");
        fermeture = false;
      };
      if (reduceMotion) fin(); else window.setTimeout(fin, 180);
    }

    // Boutons qui ouvrent la modale (le lien garde son href : il fonctionne sans JavaScript)
    $$("[data-modal-open]").forEach((declencheur) => {
      declencheur.addEventListener("click", (e) => { e.preventDefault(); ouvrir(); });
    });

    $$("[data-modal-close]", dialogue).forEach((b) => b.addEventListener("click", fermer));

    // Touche Échap : on passe par notre fermeture animée
    dialogue.addEventListener("cancel", (e) => { e.preventDefault(); fermer(); });

    // Clic sur le fond assombri (mais pas un glisser-déposer qui finit dehors)
    dialogue.addEventListener("pointerdown", (e) => { appuiSurFond = e.target === dialogue; });
    dialogue.addEventListener("click", (e) => {
      if (e.target === dialogue && appuiSurFond) fermer();
    });

    dialogue.addEventListener("close", () => {
      document.body.classList.remove("no-scroll");
      if (formDevis) formDevis.reinitialiser();
    });
  }


  /* ==========================================================
     7. DÉMARRAGE
     Chaque fonction est isolée : si l'une plante, les autres
     continuent de fonctionner.
     ========================================================== */
  function securiser(fonction, ...args) {
    try {
      return fonction(...args);
    } catch (erreur) {
      console.error(`[Voltia] ${fonction.name} :`, erreur);
    }
  }

  // Partage des outils avec d'autres scripts de la même page (js/devis.js)
  window.Voltia = { configurerFormulaire, regles, reduceMotion, nbsp, appelPHP };

  securiser(initMenu);
  securiser(initReveal);
  securiser(initCompteurs);
  securiser(initCarrousel);
  securiser(suivreClics);

  // Une page avec formulaire demande son jeton tout de suite (il sert aussi de chronomètre anti-spam)
  if ($("form")) jeton();

  const formContact = $("#form-contact");
  if (formContact) securiser(configurerFormulaire, formContact);

  const formDevisEl = $("#form-devis");
  const formDevis = formDevisEl ? securiser(configurerFormulaire, formDevisEl) : null;
  securiser(initModale, formDevis);
})();
