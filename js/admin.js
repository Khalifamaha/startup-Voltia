/* ==========================================================
   VOLTIA — admin.js : tableau de bord en direct + recherche
   (utilisé uniquement par php/admin.php)

   Communication JS ← PHP : toutes les 5 secondes, fetch() demande les chiffres
   à compteurs.php, qui les lit dans MySQL et répond en JSON. Le JavaScript
   met alors à jour les cartes et les barres sans recharger la page.
   ========================================================== */
(() => {
  "use strict";

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const etat = $("#maj");
  const lignes = $$("#compteurs li");

  /* ---------- Rafraîchissement automatique ---------- */
  async function rafraichir() {
    try {
      const reponse = await fetch("compteurs.php", { credentials: "same-origin" });
      const donnees = await reponse.json();
      if (!donnees.ok) throw new Error(donnees.message);

      // Les 4 cartes de statistiques
      Object.entries(donnees.stats).forEach(([nom, valeur]) => {
        const carte = $(`[data-stat="${nom}"]`);
        if (carte) carte.textContent = valeur;
      });

      // Les barres : la plus longue = le bouton le plus cliqué
      const max = Math.max(0, ...donnees.compteurs.map((c) => c.total));
      donnees.compteurs.forEach((c, i) => {
        const ligne = lignes[i];
        if (!ligne) return;
        ligne.querySelector("strong").textContent = c.total;                    // textContent : jamais d'injection de HTML
        ligne.querySelector(".bar i").style.width = `${max ? Math.round((100 * c.total) / max) : 0}%`;
        ligne.querySelector("small").textContent = c.dernier ? `Dernier clic : ${c.dernier}` : "Aucun clic pour le moment";
      });

      etat.textContent = `Mis à jour à ${new Date().toLocaleTimeString("fr-FR")} (toutes les 5 secondes).`;
    } catch (erreur) {
      etat.textContent = "Mise à jour impossible : " + erreur.message;
    }
  }

  if (lignes.length) window.setInterval(rafraichir, 5000);

  /* ---------- Recherche dans les messages ---------- */
  const champ = $("#recherche");
  const cartes = $$("#messages .msg-card");
  const aucun = $("#aucun-resultat");

  if (champ) {
    champ.addEventListener("input", () => {
      const mot = champ.value.trim().toLowerCase();
      let visibles = 0;
      cartes.forEach((carte) => {
        const trouve = !mot || carte.textContent.toLowerCase().includes(mot);
        carte.hidden = !trouve;
        if (trouve) visibles++;
      });
      if (aucun) aucun.hidden = visibles > 0;
    });
  }
})();
