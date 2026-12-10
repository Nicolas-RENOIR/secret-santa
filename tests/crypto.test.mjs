// tests/crypto.test.mjs — lancer avec : node tests/crypto.test.mjs
// N'utilise QUE des données fictives (exemples/tirage.exemple.csv et CSV générés à la volée).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  genererSel, deriverCle, chiffrerAvecCle, trouverParticipant, normaliserCode,
  versBase64, depuisBase64, TAILLE_BLOC,
} from '../js/crypto.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto; // Node 18

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(RACINE, 'scripts', 'chiffrer.mjs');
const EXEMPLE = path.join(RACINE, 'exemples', 'tirage.exemple.csv');
const TMP = mkdtempSync(path.join(tmpdir(), 'secret-santa-test-'));
process.on('exit', () => rmSync(TMP, { recursive: true, force: true }));

function lancerScript(csv) {
  const entree = path.join(TMP, `entree-${Math.random().toString(36).slice(2)}.csv`);
  const sortie = path.join(TMP, `sortie-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(entree, csv);
  const r = spawnSync(process.execPath, [SCRIPT, entree, sortie], { encoding: 'utf8' });
  return { ...r, sortie };
}

// ─── Normalisation ───
test('normaliserCode accepte les variantes de saisie', () => {
  for (const saisie of [
    'sapin-renne-flocon',
    'Sapin Renne  Flocon',
    '  SAPIN-RENNE-FLOCON  ',
    'sapin rénne flôcon',
    'sapin - renne - flocon',
    'sapin\trenne flocon',
  ]) {
    assert.equal(normaliserCode(saisie), 'sapin-renne-flocon', saisie);
  }
});

// ─── Chiffrement ───
// Petit tirage fictif chiffré comme le fait le script (sel commun).
async function tirageFictif(lignes) {
  const sel = genererSel();
  const participants = [];
  for (const [nom, code, destinataire] of lignes) {
    participants.push({ nom, ...(await chiffrerAvecCle(await deriverCle(code, sel), destinataire)) });
  }
  return { salt: versBase64(sel), participants };
}

const FICTIF = [
  ['Elfe1', 'sapin-renne-flocon', 'Elfe3'],
  ['Elfe2', 'etoile-cannelle-luge', 'Angélique'],
  ['Elfe3', 'grelot-moufle-houx', 'Al'],
];

test('le code seul retrouve le participant et son destinataire', async () => {
  const tirage = await tirageFictif(FICTIF);
  for (const [nom, code, destinataire] of FICTIF) {
    assert.deepEqual(await trouverParticipant(code, tirage), { nom, destinataire });
  }
});

test('un mauvais code échoue proprement (null, pas d’exception)', async () => {
  const tirage = await tirageFictif(FICTIF);
  assert.equal(await trouverParticipant('sapin-renne-glacon', tirage), null);
  assert.equal(await trouverParticipant('', tirage), null);
  assert.equal(await trouverParticipant('   ', tirage), null);
});

test('les variantes de saisie du code sont acceptées', async () => {
  const tirage = await tirageFictif(FICTIF);
  assert.equal((await trouverParticipant('Sapin Renne  Flocon', tirage))?.nom, 'Elfe1');
  assert.equal((await trouverParticipant(' SAPIN-renne-flôcon ', tirage))?.nom, 'Elfe1');
});

test('prénoms accentués et taille de texte chiffré constante', async () => {
  const tirage = await tirageFictif(FICTIF);
  assert.equal((await trouverParticipant('etoile-cannelle-luge', tirage))?.destinataire, 'Angélique');
  const tailles = tirage.participants.map((p) => depuisBase64(p.data).length);
  assert.deepEqual(new Set(tailles), new Set([TAILLE_BLOC + 16]), 'la longueur ne doit pas trahir le prénom');
  assert.equal(depuisBase64(tirage.salt).length, 16);
  for (const p of tirage.participants) assert.equal(depuisBase64(p.iv).length, 12);
  assert.notEqual(tirage.participants[0].iv, tirage.participants[1].iv, 'IV aléatoires');
});

// ─── Script : tirage d'exemple ───
test('le script chiffre le CSV d’exemple sans rien révéler', async () => {
  const csv = readFileSync(EXEMPLE, 'utf8');
  const r = lancerScript(csv);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout.trim(), /^✅ 7 participants chiffrés → /);

  const lignes = csv.trim().split('\n').slice(1).map((l) => l.split(';'));
  const sortieConsole = r.stdout + r.stderr;
  for (const [, code] of lignes) assert.ok(!sortieConsole.includes(code), 'un code a été affiché');

  const json = JSON.parse(readFileSync(r.sortie, 'utf8'));
  assert.equal(json.version, 2);
  assert.equal(json.budget, '15–20 €');
  assert.equal(json.date, '');
  assert.equal(depuisBase64(json.salt).length, 16);
  assert.equal(json.participants.length, 7);
  const brut = JSON.stringify(json);
  for (const [, code] of lignes) assert.ok(!brut.includes(code), 'un code est en clair dans le JSON');

  for (const p of json.participants) assert.deepEqual(Object.keys(p).sort(), ['data', 'iv', 'nom']);
  for (const [prenom, code, tirage] of lignes) {
    assert.deepEqual(await trouverParticipant(code, json), { nom: prenom, destinataire: tirage });
  }
});

// ─── Script : validation ───
const ENTETE = 'prenom;code;tirage\n';
const casInvalides = {
  'quelqu’un se tire lui-même': [
    'Elfe1;aaa-bbb-ccc;Elfe1', 'Elfe2;ddd-eee-fff;Elfe3', 'Elfe3;ggg-hhh-iii;Elfe2',
    /se tire elle-même/,
  ],
  'prénom en double': [
    'Elfe1;aaa-bbb-ccc;Elfe2', 'Elfe2;ddd-eee-fff;Elfe1', 'Elfe1;ggg-hhh-iii;Elfe2',
    /apparaît 2 fois/,
  ],
  'quelqu’un reçoit deux fois': [
    'Elfe1;aaa-bbb-ccc;Elfe3', 'Elfe2;ddd-eee-fff;Elfe3', 'Elfe3;ggg-hhh-iii;Elfe1',
    /tirée 2 fois/,
  ],
  'prénom tiré inconnu': [
    'Elfe1;aaa-bbb-ccc;Elfe2', 'Elfe2;ddd-eee-fff;Elfe9', 'Elfe3;ggg-hhh-iii;Elfe1',
    /n'existe pas/,
  ],
  'code manquant': [
    'Elfe1;aaa-bbb-ccc;Elfe2', 'Elfe2;;Elfe3', 'Elfe3;ggg-hhh-iii;Elfe1',
    /code manquant/,
  ],
  'code en double': [
    'Elfe1;aaa-bbb-ccc;Elfe2', 'Elfe2;Aaa Bbb Ccc;Elfe3', 'Elfe3;ggg-hhh-iii;Elfe1',
    /même code secret/,
  ],
};

for (const [nom, cas] of Object.entries(casInvalides)) {
  test(`validation : ${nom}`, () => {
    const attendu = cas.pop();
    const r = lancerScript(ENTETE + cas.join('\n') + '\n');
    assert.equal(r.status, 1, `le script aurait dû échouer :\n${r.stdout}`);
    assert.match(r.stderr, attendu);
    assert.ok(!existsSync(r.sortie), 'aucun fichier ne doit être écrit');
    for (const ligne of cas) {
      const code = ligne.split(';')[1];
      if (code) assert.ok(!r.stderr.includes(code), 'un code a été affiché');
    }
  });
}

test('validation : la colonne tirage n’apparaît jamais dans les erreurs', () => {
  // Deux erreurs à la fois ; « Zorglub » n'est cité que dans la colonne tirage.
  const r = lancerScript(ENTETE + 'Elfe1;aaa-bbb-ccc;Zorglub\nElfe2;ddd-eee-fff;Elfe2\nElfe3;ggg-hhh-iii;Elfe1\n');
  assert.equal(r.status, 1);
  assert.ok(!r.stderr.includes('Zorglub'));
});
