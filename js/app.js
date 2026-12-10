// js/app.js — écrans, connexion, déchiffrement, enchaînement des animations.
// Rien n'est stocké : ni le code, ni le résultat (seul le fait d'avoir vu l'intro l'est, pour la session).

import { dechiffrer, cryptoDisponible } from './crypto.js';
import { Roue } from './wheel.js';
import { demarrerCiel, creerGuirlande, creerConfettis, son } from './effects.js';

const $ = (sel) => document.querySelector(sel);
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const reduit = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const CLE_INTRO = 'secret-santa:intro-vue';
const ICONES = ['ico-boule', 'ico-etoile', 'ico-cadeau', 'ico-moufle', 'ico-cloche', 'ico-sucre', 'ico-flocon', 'ico-bonnet'];

const etat = {
  donnees: null,
  joueur: null,
  destinataire: null, // en mémoire uniquement
  occupe: false,
};

let guirlande, confettis, roue;

/* ─────────── Utilitaires ─────────── */

function lireSession(cle) {
  try { return sessionStorage.getItem(cle); } catch { return null; }
}
function ecrireSession(cle, valeur) {
  try { sessionStorage.setItem(cle, valeur); } catch { /* navigation privée stricte : tant pis */ }
}

function annoncer(texte) {
  const zone = $('#annonce');
  zone.textContent = '';
  setTimeout(() => { zone.textContent = texte; }, 50);
}

function rejouerClasse(element, classe) {
  element.classList.remove(classe);
  void element.offsetWidth; // force le redémarrage de l'animation
  element.classList.add(classe);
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

/* ─────────── Données ─────────── */

async function chargerDonnees() {
  const reponse = await fetch('data/tirage.json', { cache: 'no-cache' });
  if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`);
  const json = await reponse.json();
  if (!json || !Array.isArray(json.participants) || json.participants.length < 2) {
    throw new Error('Format inattendu');
  }
  return json;
}

/* ─────────── 1. Intro ─────────── */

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
  const ecran = $('#ecran-intro');
  return new Promise((resolve) => {
    let fini = false;
    const terminer = () => {
      if (fini) return;
      fini = true;
      clearTimeout(minuteur);
      ecran.removeEventListener('pointerdown', terminer);
      document.removeEventListener('keydown', clavier);
      resolve();
    };
    const clavier = (e) => {
      if (['Enter', ' ', 'Escape'].includes(e.key)) {
        e.preventDefault();
        terminer();
      }
    };
    const minuteur = setTimeout(terminer, 6000);
    ecran.addEventListener('pointerdown', terminer);
    document.addEventListener('keydown', clavier);
    $('#btn-passer').addEventListener('click', terminer);

    montrerEcran('intro');
    ecran.classList.add('joue');
    setTimeout(() => guirlande.allumer(), 250);
  });
}

/* ─────────── 2. Connexion ─────────── */

function construireChips(participants) {
  const conteneur = $('#chips');
  conteneur.replaceChildren();
  participants.forEach((p, i) => {
    const label = document.createElement('label');
    label.className = 'chip';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'prenom';
    input.value = p.nom;
    const corps = document.createElement('span');
    corps.className = 'chip-corps';
    corps.style.setProperty('--i', i);
    corps.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#${ICONES[i % ICONES.length]}"/></svg>`;
    corps.append(document.createTextNode(p.nom));
    label.append(input, corps);
    conteneur.appendChild(label);
    // Au doigt ou à la souris, on enchaîne sur le code ; au clavier, on laisse
    // les flèches naviguer entre les prénoms.
    let viaPointeur = false;
    label.addEventListener('pointerdown', () => { viaPointeur = true; });
    input.addEventListener('change', () => {
      afficherMessage('');
      if (viaPointeur) $('#code').focus({ preventScroll: true });
      viaPointeur = false;
    });
  });
}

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

function humeurLutin(humeur, duree = 900) {
  const lutin = $('#lutin');
  lutin.classList.remove('fouille', 'non', 'joie');
  if (!humeur) return;
  void lutin.getBoundingClientRect();
  lutin.classList.add(humeur);
  if (duree) setTimeout(() => lutin.classList.remove(humeur), duree);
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

  const form = evenement.currentTarget;
  const choix = form.querySelector('input[name="prenom"]:checked');
  const champ = $('#code');
  const bouton = $('#btn-decouvrir');
  rejouerClasse(bouton, 'rebond');

  if (!choix) {
    afficherMessage('Choisis d’abord ton prénom 🎄');
    secouerCarte();
    form.querySelector('input[name="prenom"]')?.focus();
    return;
  }
  if (!champ.value.trim()) {
    afficherMessage('N’oublie pas ton code secret 🔑');
    secouerCarte();
    champ.focus();
    return;
  }

  const participant = etat.donnees.participants.find((p) => p.nom === choix.value);
  etat.occupe = true;
  afficherMessage('');
  bouton.disabled = true;
  $('#attente').hidden = false;
  humeurLutin('fouille', 0);

  const debut = performance.now();
  let resultat = null;
  let panne = false;
  try {
    resultat = await dechiffrer(champ.value, participant);
  } catch {
    panne = true;
  }
  await attendre(Math.max(0, (reduit ? 300 : 1300) - (performance.now() - debut)));

  $('#attente').hidden = true;
  bouton.disabled = false;
  etat.occupe = false;

  if (!resultat) {
    humeurLutin('non');
    afficherMessage(panne
      ? 'Oups, ce navigateur ne sait pas ouvrir la lettre du lutin. Essaie avec un autre navigateur 🧝'
      : 'Oups, le lutin ne reconnaît pas ce code 🧝');
    secouerCarte();
    champ.focus();
    champ.select();
    return;
  }

  champ.value = '';
  etat.joueur = participant.nom;
  etat.destinataire = resultat;
  humeurLutin('joie', 800);
  await attendre(reduit ? 100 : 650);
  preparerRoue();
  montrerEcran('roue');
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
  $('#astuce-son').hidden = son.actif;
}

async function surTourner() {
  const bouton = $('#btn-tourner');
  if (bouton.disabled) return;
  rejouerClasse(bouton, 'rebond');
  bouton.disabled = true;
  bouton.querySelector('.btn-texte').textContent = 'Ça tourne…';
  annoncer('La roue tourne…');

  await roue.tournerVers(etat.destinataire);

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

/* ─────────── Son ─────────── */

function initSon() {
  const bouton = $('#btn-son');
  bouton.addEventListener('click', () => {
    const actif = !son.actif;
    son.definir(actif);
    bouton.setAttribute('aria-pressed', String(actif));
    const libelle = actif ? 'Couper le son' : 'Activer le son';
    bouton.setAttribute('aria-label', libelle);
    bouton.title = libelle;
    $('#astuce-son').hidden = actif;
    rejouerClasse(bouton, 'rebond');
  });
}

/* ─────────── Démarrage ─────────── */

async function demarrer() {
  demarrerCiel($('#canvas-ciel'), { reduit });
  guirlande = creerGuirlande($('#guirlande-svg'));
  confettis = creerConfettis($('#canvas-confettis'));
  roue = new Roue($('#roue-svg'), { reduit, onTic: () => son.tic() });
  preparerTitre();
  initSon();

  $('#form-connexion').addEventListener('submit', surConnexion);
  $('#btn-tourner').addEventListener('click', surTourner);
  $('#btn-revoir').addEventListener('click', () => {
    rejouerClasse($('#btn-revoir'), 'rebond');
    lancerRevelation();
  });

  const chargement = chargerDonnees().then(
    (donnees) => {
      etat.donnees = donnees;
      construireChips(donnees.participants);
    },
    () => erreurChargement('Le lutin n’arrive pas à ouvrir la liste des participants 😢 Recharge la page dans un instant.'),
  );

  if (!cryptoDisponible()) {
    chargement.then(() => erreurChargement('Ce navigateur ne permet pas d’ouvrir les lettres du lutin. Ouvre le lien dans Safari, Chrome ou Firefox à jour 🎄'));
  }

  if (!reduit && !lireSession(CLE_INTRO)) {
    await jouerIntro();
    ecrireSession(CLE_INTRO, '1');
  } else {
    $('#ecran-intro').hidden = true;
  }
  guirlande.allumer({ instant: reduit });
  $('#btn-son').hidden = false;
  montrerEcran('connexion');
}

demarrer();
