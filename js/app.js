// js/app.js — écrans, connexion, déchiffrement, enchaînement des animations.
//
// Le code seul suffit : il identifie le participant et révèle son destinataire.
// Une fois la roue tournée, le résultat est gardé dans le localStorage de
// l'appareil : en revenant, on retombe directement sur sa carte.

import { trouverParticipant, cryptoDisponible } from './crypto.js';
import { Roue } from './wheel.js';
import { demarrerCiel, creerGuirlande, creerConfettis, son } from './effects.js';

const $ = (sel) => document.querySelector(sel);
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const reduit = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const CLE_RESULTAT = 'secret-santa:resultat';
const DUREE_INTRO = 7200;

const etat = {
  donnees: null,
  joueur: null,
  destinataire: null,
  occupe: false,
};

let guirlande, confettis, roue;

/* ─────────── Utilitaires ─────────── */

function annoncer(texte) {
  const zone = $('#annonce');
  zone.textContent = '';
  setTimeout(() => { zone.textContent = texte; }, 50);
}

function rejouerClasse(element, classe) {
  element.classList.remove(classe);
  void element.getBoundingClientRect(); // force le redémarrage de l'animation
  element.classList.add(classe);
}

function rebondir(element) {
  if (reduit) return;
  element.animate([
    { transform: 'scale(1)' },
    { transform: 'scale(.9, 1.08)', offset: 0.3 },
    { transform: 'scale(1.08, .94)', offset: 0.55 },
    { transform: 'scale(.98, 1.02)', offset: 0.8 },
    { transform: 'scale(1)' },
  ], { duration: 500 });
}

function montrerEcran(id) {
  const prochain = $(`#ecran-${id}`);
  const actuel = document.querySelector('.ecran.actif');
  if (actuel === prochain) return;
  if (actuel) {
    actuel.classList.remove('actif');
    actuel.classList.add('sortie');
    setTimeout(() => {
      actuel.hidden = true;
      actuel.classList.remove('sortie');
    }, reduit ? 250 : 700);
  }
  prochain.hidden = false;
  prochain.scrollTop = 0;
  void prochain.offsetWidth;
  prochain.classList.add('actif');
  const cible = prochain.querySelector('[tabindex="-1"]');
  if (cible) setTimeout(() => cible.focus({ preventScroll: true }), reduit ? 50 : 500);
}

function insererPereNoel(conteneur) {
  conteneur.prepend($('#tpl-pere-noel').content.cloneNode(true));
}

/* ─────────── Mémoire du résultat (localStorage) ─────────── */

function lireResultat(donnees) {
  try {
    const r = JSON.parse(localStorage.getItem(CLE_RESULTAT));
    // Le sel identifie le tirage : si le tirage a été refait, on oublie l'ancien résultat.
    if (r && r.sel === donnees.salt && typeof r.destinataire === 'string'
        && donnees.participants.some((p) => p.nom === r.joueur)) {
      return r;
    }
  } catch { /* stockage indisponible ou illisible */ }
  return null;
}

function ecrireResultat() {
  try {
    localStorage.setItem(CLE_RESULTAT, JSON.stringify({
      sel: etat.donnees.salt,
      joueur: etat.joueur,
      destinataire: etat.destinataire,
    }));
  } catch { /* navigation privée stricte : tant pis */ }
}

/* ─────────── Données ─────────── */

async function chargerDonnees() {
  const reponse = await fetch('data/tirage.json', { cache: 'no-cache' });
  if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
  const json = await reponse.json();
  if (!json || typeof json.salt !== 'string' || !Array.isArray(json.participants) || json.participants.length < 2) {
    throw new Error('Format inattendu');
  }
  return json;
}

/* ─────────── 1. Intro (à chaque visite) ─────────── */

function preparerTitre() {
  const titre = $('#titre-intro');
  let i = 0;
  for (const mot of ['Secret', 'Santa']) {
    const span = document.createElement('span');
    span.className = 'mot';
    span.setAttribute('aria-hidden', 'true');
    for (const lettre of mot) {
      const l = document.createElement('span');
      l.className = 'lettre';
      l.textContent = lettre;
      l.style.setProperty('--d', `${(0.25 + i * 0.075).toFixed(3)}s`);
      span.appendChild(l);
      i++;
    }
    titre.appendChild(span);
  }
}

function jouerIntro() {
  montrerEcran('intro');
  $('#ecran-intro').classList.add('joue');
  setTimeout(() => guirlande.allumer(), 250);
  return attendre(DUREE_INTRO);
}

/* ─────────── 2. Connexion ─────────── */

function afficherMessage(texte) {
  $('#message').textContent = texte;
}

// Web Animations : la secousse se superpose sans remplacer l'animation CSS
// d'entrée de la carte (sinon celle-ci se rejoue et la carte clignote).
function secouerCarte() {
  if (reduit) return;
  $('#etiquette').animate([
    { transform: 'none' },
    { transform: 'translateX(-11px) rotate(-1.5deg)', offset: 0.15 },
    { transform: 'translateX(11px) rotate(1.5deg)', offset: 0.3 },
    { transform: 'translateX(-8px) rotate(-1deg)', offset: 0.45 },
    { transform: 'translateX(8px) rotate(1deg)', offset: 0.6 },
    { transform: 'translateX(-4px)', offset: 0.75 },
    { transform: 'translateX(2px)', offset: 0.9 },
    { transform: 'none' },
  ], { duration: 550, easing: 'ease-out' });
}

function humeurPereNoel(humeur, duree = 900) {
  const pn = $('#pn-carte');
  pn.classList.remove('fouille', 'non', 'joie');
  if (!humeur) return;
  void pn.getBoundingClientRect();
  pn.classList.add(humeur);
  if (duree) setTimeout(() => pn.classList.remove(humeur), duree);
}

function erreurChargement(texte) {
  $('#form-connexion').hidden = true;
  const bloc = $('#erreur-chargement');
  bloc.textContent = texte;
  bloc.hidden = false;
}

async function surConnexion(evenement) {
  evenement.preventDefault();
  if (etat.occupe || !etat.donnees) return;

  const champ = $('#code');
  const bouton = $('#btn-decouvrir');
  rebondir(bouton);

  if (!champ.value.trim()) {
    afficherMessage('N’oublie pas ton code secret 🔑');
    son.erreur();
    secouerCarte();
    champ.focus();
    return;
  }

  etat.occupe = true;
  afficherMessage('');
  bouton.disabled = true;
  $('#attente').hidden = false;
  humeurPereNoel('fouille', 0);

  const debut = performance.now();
  let resultat = null;
  let panne = false;
  try {
    resultat = await trouverParticipant(champ.value, etat.donnees);
  } catch {
    panne = true;
  }
  await attendre(Math.max(0, (reduit ? 300 : 1300) - (performance.now() - debut)));

  $('#attente').hidden = true;
  bouton.disabled = false;
  etat.occupe = false;

  if (!resultat) {
    humeurPereNoel('non');
    son.erreur();
    afficherMessage(panne
      ? 'Oups, ce navigateur ne sait pas ouvrir la lettre du Père Noël. Essaie avec un autre navigateur 🎅'
      : 'Oups, le Père Noël ne reconnaît pas ce code 🎅');
    secouerCarte();
    champ.focus();
    champ.select();
    return;
  }

  etat.joueur = resultat.nom;
  etat.destinataire = resultat.destinataire;
  preparerRoue();
  await transitionVersRoue();
}

/** Bon code : le bouton passe au vert, le Père Noël saute de joie,
 *  puis s'envole avec l'étiquette dans une gerbe d'étincelles ; la roue arrive. */
async function transitionVersRoue() {
  const bouton = $('#btn-decouvrir');
  const texte = bouton.querySelector('.btn-texte');
  const etiquette = $('#etiquette');
  etat.occupe = true;
  bouton.disabled = true;
  bouton.classList.add('succes');
  texte.textContent = 'C’est bien toi !';
  humeurPereNoel('joie', 0);
  son.grelots();

  let envol = null;
  if (!reduit) {
    await attendre(900);
    const r = etiquette.getBoundingClientRect();
    confettis.etincelles(r.left + r.width / 2, r.top + r.height / 2);
    son.envol();
    envol = etiquette.animate([
      { transform: 'none', opacity: 1 },
      { transform: 'translateY(10px) scale(1.04, .95)', opacity: 1, offset: 0.18 },
      { transform: 'translateY(-115vh) rotate(-10deg) scale(.55)', opacity: 0.6 },
    ], { duration: 850, easing: 'cubic-bezier(.55, 0, .75, .4)', fill: 'forwards' });
    await attendre(330); // la roue commence à arriver pendant que l'étiquette s'envole
  } else {
    await attendre(300);
  }
  montrerEcran('roue');

  // Remise à zéro de l'écran de connexion, une fois caché.
  setTimeout(() => {
    envol?.cancel();
    $('#code').value = '';
    bouton.disabled = false;
    bouton.classList.remove('succes');
    texte.textContent = 'Découvrir';
    humeurPereNoel(null);
    etat.occupe = false;
  }, 1000);
}

/* ─────────── 3. La roue ─────────── */

function melanger(liste) {
  const l = [...liste];
  for (let i = l.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [l[i], l[j]] = [l[j], l[i]];
  }
  return l;
}

function preparerRoue() {
  const autres = etat.donnees.participants.map((p) => p.nom).filter((n) => n !== etat.joueur);
  if (!autres.includes(etat.destinataire)) autres.push(etat.destinataire);
  roue.definirNoms(melanger(autres));
  $('#nom-joueur').textContent = etat.joueur;
  const bouton = $('#btn-tourner');
  bouton.disabled = false;
  bouton.querySelector('.btn-texte').textContent = 'Faire tourner';
}

async function surTourner() {
  const bouton = $('#btn-tourner');
  if (bouton.disabled) return;
  rebondir(bouton);
  bouton.disabled = true;
  bouton.querySelector('.btn-texte').textContent = 'Ça tourne…';
  annoncer('La roue tourne…');

  await roue.tournerVers(etat.destinataire);

  ecrireResultat();
  son.carillon();
  try { navigator.vibrate?.([40, 60, 90]); } catch { /* pas de vibration */ }
  roue.surligner(etat.destinataire);
  bouton.querySelector('.btn-texte').textContent = 'Et le prénom est…';
  await attendre(reduit ? 500 : 1500);
  montrerEcran('revelation');
  await attendre(reduit ? 0 : 350);
  lancerRevelation();
}

/* ─────────── 4. Révélation ─────────── */

function lancerRevelation() {
  const { budget, date } = etat.donnees;
  const nom = etat.destinataire;
  const scene = $('#scene-cadeau');

  $('#carte-nom').textContent = nom;
  $('#carte-resultat').style.setProperty('--longueur', Math.max(6, [...nom].length));
  $('#carte-budget').textContent = budget || '15–20 €';
  $('#carte-date').textContent = date || '';
  $('#carte-date-ligne').hidden = !date;

  confettis.arreter();
  rejouerClasse(scene, 'joue');

  const message = `Tu offres un cadeau à ${nom} ! Budget : ${budget || '15–20 €'}.${date ? ` Échange des cadeaux : ${date}.` : ''}`;
  if (reduit) {
    annoncer(message);
    return;
  }
  setTimeout(() => {
    const boite = scene.querySelector('.boite').getBoundingClientRect();
    confettis.explosion(boite.left + boite.width / 2, boite.top + boite.height * 0.42);
    son.ouverture();
  }, 1650);
  setTimeout(() => confettis.pluie(3500), 2300);
  setTimeout(() => annoncer(message), 3000);
}

/* ─────────── Clavier mobile ─────────── */
// Les écrans sont en position fixe : le navigateur ne peut pas faire défiler la
// page pour montrer le champ sous le clavier. On s'en charge, en UN seul
// mouvement fluide :
//  1. dès le toucher, avant même l'ouverture du clavier, la carte glisse vers le
//     haut en réservant une place estimée pour le clavier (le champ est alors déjà
//     hors de portée du clavier, Safari n'a plus besoin de décaler la page) ;
//  2. quand le clavier est ouvert, on ne bouge que si la place réservée ne suffit
//     pas, en prolongeant le même glissement (jamais de saut).

const PART_CLAVIER_ESTIMEE = 0.5; // part de la hauteur d'écran réservée au clavier
let champActif = false;
let hauteurInitiale = 0;
let glissement = null;

/** Parties de l'écran à éviter (haut : décalage iOS, bas : clavier réel ou estimé). */
function zoneVisible() {
  const vv = window.visualViewport;
  const h = window.innerHeight;
  const haut = vv ? Math.max(0, vv.offsetTop) : 0;
  let bas = vv ? Math.max(0, h - vv.height - haut) : 0;
  if (champActif) {
    // Le bas estimé est exprimé par rapport à la hauteur d'écran au moment du toucher
    // (sur Android, l'écran rétrécit quand le clavier s'ouvre).
    bas = Math.max(bas, h - hauteurInitiale * (1 - PART_CLAVIER_ESTIMEE));
  }
  return { haut, bas, hauteur: h - haut - bas };
}

/** Fait défiler l'écran pour centrer le champ et le bouton dans la zone visible. */
function cadrerChamp(ecran, { haut, hauteur }) {
  const marge = 12;
  const debut = $('#code').closest('.champ').getBoundingClientRect().top;
  const fin = $('#btn-decouvrir').getBoundingClientRect().bottom;
  const zoneHaut = haut + marge;
  const zoneBas = haut + hauteur - marge;
  const decalage = fin - debut <= zoneBas - zoneHaut
    ? (debut + fin) / 2 - (zoneHaut + zoneBas) / 2 // tout tient : on centre
    : debut - zoneHaut; // sinon, priorité au champ
  ecran.scrollTop += decalage;
}

/**
 * Recalcule la mise en page de l'écran de connexion. Les changements sont appliqués
 * d'un coup, puis animés depuis la position affichée (technique FLIP) : même si
 * on est appelé plusieurs fois pendant l'ouverture du clavier, on ne voit qu'un
 * glissement continu.
 */
function ajusterPourClavier() {
  const racine = document.documentElement.style;
  const ecran = $('#ecran-connexion');
  const contenu = ecran.querySelector('.contenu');
  const visible = ecran.classList.contains('actif');
  const avant = visible ? contenu.getBoundingClientRect().top : 0;
  glissement?.cancel();

  const zone = zoneVisible();
  racine.setProperty('--vv-haut', `${Math.round(zone.haut)}px`);
  racine.setProperty('--vv-bas', `${Math.round(zone.bas)}px`);
  if (!visible) return;
  if (champActif) cadrerChamp(ecran, zone);

  const ecart = avant - contenu.getBoundingClientRect().top;
  if (Math.abs(ecart) > 1 && !reduit) {
    glissement = contenu.animate(
      [{ transform: `translateY(${ecart}px)` }, { transform: 'none' }],
      { duration: 380, easing: 'cubic-bezier(.22, 1, .36, 1)' },
    );
  }
}

function suivreClavier() {
  const champ = $('#code');
  const activer = () => {
    if (champActif) return;
    champActif = true;
    hauteurInitiale = window.innerHeight;
    ajusterPourClavier();
  };
  // pointerdown : on glisse avant même que le clavier commence à s'ouvrir.
  champ.addEventListener('pointerdown', activer);
  champ.addEventListener('focus', activer);
  // À la sortie du champ, on attend la fermeture du clavier (événement resize).
  champ.addEventListener('blur', () => { champActif = false; });

  // Réponses synchrones (avant l'affichage de l'image suivante) : pas de saut.
  window.visualViewport?.addEventListener('resize', ajusterPourClavier);
  window.visualViewport?.addEventListener('scroll', ajusterPourClavier);
  window.addEventListener('resize', ajusterPourClavier);
  ajusterPourClavier();
}

/* ─────────── Démarrage ─────────── */

async function demarrer() {
  demarrerCiel($('#canvas-ciel'), { reduit });
  guirlande = creerGuirlande($('#guirlande-svg'));
  confettis = creerConfettis($('#canvas-confettis'));
  roue = new Roue($('#roue-svg'), { reduit, onTic: () => son.tic() });
  preparerTitre();
  insererPereNoel($('#pn-intro'));
  insererPereNoel($('#pn-carte'));
  insererPereNoel($('#pn-revelation'));

  // Son toujours actif : débloqué dès le premier geste (exigence des navigateurs).
  for (const type of ['pointerdown', 'touchend', 'click', 'keydown']) {
    document.addEventListener(type, () => son.deverrouiller(), { capture: true, passive: true });
  }

  suivreClavier();
  $('#form-connexion').addEventListener('submit', surConnexion);
  $('#btn-tourner').addEventListener('click', surTourner);

  const chargement = chargerDonnees().then(
    (donnees) => {
      etat.donnees = donnees;
      if (!cryptoDisponible()) {
        erreurChargement('Ce navigateur ne permet pas d’ouvrir les lettres du Père Noël. Ouvre le lien dans Safari, Chrome ou Firefox à jour 🎄');
      }
      return donnees;
    },
    () => {
      erreurChargement('Le Père Noël n’arrive pas à ouvrir sa liste 😢 Recharge la page dans un instant.');
      return null;
    },
  );

  if (reduit) {
    $('#ecran-intro').hidden = true;
  } else {
    await jouerIntro();
  }
  guirlande.allumer({ instant: reduit });

  // Déjà tiré sur cet appareil ? On retourne directement à sa carte.
  const donnees = await chargement;
  const memoire = donnees && lireResultat(donnees);
  if (memoire) {
    etat.joueur = memoire.joueur;
    etat.destinataire = memoire.destinataire;
    montrerEcran('revelation');
    await attendre(reduit ? 0 : 350);
    lancerRevelation();
    return;
  }
  montrerEcran('connexion');
}

demarrer();
