#!/usr/bin/env node
// scripts/chiffrer.mjs — chiffre le tirage du Secret Santa (Node 18+, aucune dépendance).
//
//   node scripts/chiffrer.mjs [chemin_csv] [chemin_sortie]
//
// Par défaut : lit secret/tirage.csv et écrit data/tirage.json.
// Le script n'affiche JAMAIS le tirage ni les codes, même en cas d'erreur.

// ───────────── À personnaliser ─────────────
const BUDGET = "15–20 €";
const DATE = ""; // ex. "samedi 20 décembre" — affichée seulement si renseignée
// ───────────────────────────────────────────

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { genererSel, deriverCle, chiffrerAvecCle, versBase64, normaliserCode, TAILLE_BLOC } from '../js/crypto.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto; // Node 18

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENTREE_DEFAUT = path.join(RACINE, 'secret', 'tirage.csv');
const SORTIE_DEFAUT = path.join(RACINE, 'data', 'tirage.json');

class ErreurTirage extends Error {
  constructor(problemes) {
    super('Tirage invalide');
    this.problemes = problemes;
  }
}

const cle = (prenom) => prenom.normalize('NFC').toLocaleLowerCase('fr');
const sansGuillemets = (s) => s.trim().replace(/^"(.*)"$/s, '$1').trim();

function lireCsv(texte) {
  const lignes = texte.replace(/^﻿/, '').split(/\r?\n/);
  const entete = (lignes[0] ?? '').split(';').map((c) => sansGuillemets(c).toLowerCase());
  const col = {
    prenom: entete.indexOf('prenom'),
    code: entete.indexOf('code'),
    tirage: entete.indexOf('tirage'),
  };
  if (col.prenom < 0 || col.code < 0 || col.tirage < 0) {
    throw new ErreurTirage(['En-tête attendu en première ligne : prenom;code;tirage (séparateur « ; »).']);
  }
  const lignesTirage = [];
  for (let i = 1; i < lignes.length; i++) {
    if (!lignes[i].trim()) continue;
    const cellules = lignes[i].split(';').map(sansGuillemets);
    lignesTirage.push({
      ligne: i + 1,
      prenom: (cellules[col.prenom] ?? '').normalize('NFC'),
      code: cellules[col.code] ?? '',
      tirage: (cellules[col.tirage] ?? '').normalize('NFC'),
    });
  }
  return lignesTirage;
}

// Les messages citent des numéros de ligne et des prénoms de la colonne « prenom »
// (la liste des participants est publique), jamais la colonne « tirage » ni les codes.
function valider(lignes) {
  const problemes = [];
  const avertissements = [];
  const etiquette = (l) => `Ligne ${l.ligne}${l.prenom ? ` (${l.prenom})` : ''}`;

  if (lignes.length < 2) problemes.push('Il faut au moins 2 participants.');

  // Prénoms : présents, uniques (chacun ne donne qu'une fois), pas trop longs.
  const parPrenom = new Map();
  for (const l of lignes) {
    if (!l.prenom) {
      problemes.push(`Ligne ${l.ligne} : prénom manquant.`);
      continue;
    }
    if (new TextEncoder().encode(l.prenom).length >= TAILLE_BLOC) {
      problemes.push(`${etiquette(l)} : prénom trop long.`);
    }
    const k = cle(l.prenom);
    if (!parPrenom.has(k)) parPrenom.set(k, []);
    parPrenom.get(k).push(l);
  }
  for (const groupe of parPrenom.values()) {
    if (groupe.length > 1) {
      problemes.push(
        `Le prénom « ${groupe[0].prenom} » apparaît ${groupe.length} fois (lignes ${groupe.map((l) => l.ligne).join(', ')}) : chacun ne doit offrir qu'une seule fois.`,
      );
    }
  }

  // Codes : présents et uniques.
  const parCode = new Map();
  for (const l of lignes) {
    const code = normaliserCode(l.code);
    if (!code) {
      problemes.push(`${etiquette(l)} : code manquant.`);
      continue;
    }
    if (code.split('-').length !== 3) {
      avertissements.push(`${etiquette(l)} : le code ne contient pas 3 mots (accepté quand même).`);
    }
    if (!parCode.has(code)) parCode.set(code, []);
    parCode.get(code).push(l);
  }
  for (const groupe of parCode.values()) {
    if (groupe.length > 1) {
      problemes.push(`${groupe.map(etiquette).join(' et ')} : même code secret. Chaque code doit être unique.`);
    }
  }

  // Tirage : prénom connu, pas soi-même, chacun reçoit exactement une fois.
  const recus = new Map();
  let tirageIncomplet = false;
  for (const l of lignes) {
    if (!l.tirage) {
      problemes.push(`${etiquette(l)} : la colonne « tirage » est vide.`);
      tirageIncomplet = true;
      continue;
    }
    const k = cle(l.tirage);
    const destinataire = parPrenom.get(k)?.[0];
    if (!destinataire) {
      problemes.push(`${etiquette(l)} : le prénom tiré n'existe pas dans la colonne « prenom » (faute de frappe ?).`);
      tirageIncomplet = true;
      continue;
    }
    l.destinataire = destinataire.prenom; // orthographe canonique
    if (k === cle(l.prenom)) problemes.push(`${etiquette(l)} : la personne se tire elle-même.`);
    if (!recus.has(k)) recus.set(k, []);
    recus.get(k).push(l.ligne);
  }
  for (const lignesRecu of recus.values()) {
    if (lignesRecu.length > 1) {
      problemes.push(
        `Une même personne est tirée ${lignesRecu.length} fois (lignes ${lignesRecu.join(', ')}) : chacun doit recevoir exactement un cadeau.`,
      );
    }
  }
  if (!tirageIncomplet) {
    const oublies = [...parPrenom.keys()].filter((k) => !recus.has(k)).length;
    if (oublies > 0) problemes.push(`${oublies} personne(s) ne reçoivent aucun cadeau.`);
  }

  return { problemes, avertissements };
}

async function principal() {
  const args = process.argv.slice(2);
  if (args.includes('-h') || args.includes('--help')) {
    console.log('Usage : node scripts/chiffrer.mjs [chemin_csv] [chemin_sortie]');
    console.log('Par défaut : secret/tirage.csv → data/tirage.json');
    return;
  }
  const entree = args[0] ? path.resolve(args[0]) : ENTREE_DEFAUT;
  const sortie = args[1] ? path.resolve(args[1]) : SORTIE_DEFAUT;

  let texte;
  try {
    texte = await readFile(entree, 'utf8');
  } catch {
    console.error(`❌ Fichier introuvable : ${path.relative(process.cwd(), entree) || entree}`);
    console.error('   Dépose le tirage dans secret/tirage.csv (voir README).');
    process.exitCode = 1;
    return;
  }

  const lignes = lireCsv(texte);
  const { problemes, avertissements } = valider(lignes);
  for (const a of avertissements) console.warn(`⚠️  ${a}`);
  if (problemes.length) throw new ErreurTirage(problemes);

  // Un sel commun au tirage : le site retrouve le participant à partir du code seul.
  const sel = genererSel();
  const participants = [];
  for (const l of lignes) {
    const cle = await deriverCle(l.code, sel, ['encrypt']);
    participants.push({ nom: l.prenom, ...(await chiffrerAvecCle(cle, l.destinataire)) });
  }
  participants.sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }));

  const json = { version: 2, budget: BUDGET, date: DATE, salt: versBase64(sel), participants };
  await mkdir(path.dirname(sortie), { recursive: true });
  await writeFile(sortie, JSON.stringify(json, null, 2) + '\n', 'utf8');

  const affichage = path.relative(process.cwd(), sortie) || sortie;
  console.log(`✅ ${participants.length} participants chiffrés → ${affichage.split(path.sep).join('/')}`);
}

principal().catch((e) => {
  if (e instanceof ErreurTirage) {
    console.error("❌ Le tirage n'est pas valide :");
    for (const p of e.problemes) console.error(`   • ${p}`);
    console.error("   Rien n'a été écrit. Corrige le fichier puis relance le script.");
  } else {
    // Message générique : on n'affiche pas l'erreur brute, qui pourrait contenir des données.
    console.error('❌ Erreur inattendue pendant le chiffrement. Rien n\'a été écrit.');
  }
  process.exitCode = 1;
});
