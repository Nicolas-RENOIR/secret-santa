// js/crypto.js — logique de chiffrement partagée entre le navigateur et Node (Web Crypto).
//
// PBKDF2-SHA-256 (600 000 itérations) → clé AES-GCM 256 bits.
// Le prénom chiffré est complété à une longueur fixe pour que la taille
// du texte chiffré ne trahisse pas la longueur du prénom tiré.

export const ITERATIONS = 600_000;
export const TAILLE_BLOC = 64; // octets chiffrés par participant, quel que soit le prénom

const encodeur = new TextEncoder();
const decodeur = new TextDecoder();

function webcrypto() {
  const c = globalThis.crypto;
  if (!c || !c.subtle) {
    throw new Error("Web Crypto n'est pas disponible (page non sécurisée ?)");
  }
  return c;
}

/** Vérifie que Web Crypto est utilisable dans cet environnement. */
export function cryptoDisponible() {
  try {
    webcrypto();
    return true;
  } catch {
    return false;
  }
}

/**
 * Normalise un code saisi : accents retirés, minuscules, espaces autour
 * supprimés, suites d'espaces ou de tirets remplacées par un seul tiret.
 * « Sapin Renne  Flocon » → « sapin-renne-flocon »
 */
export function normaliserCode(code) {
  return String(code ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function versBase64(octets) {
  let s = '';
  for (const o of octets) s += String.fromCharCode(o);
  return btoa(s);
}

export function depuisBase64(b64) {
  const s = atob(b64);
  const octets = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) octets[i] = s.charCodeAt(i);
  return octets;
}

async function deriverCle(code, sel, usages) {
  const { subtle } = webcrypto();
  const base = await subtle.importKey(
    'raw',
    encodeur.encode(normaliserCode(code)),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sel, iterations: ITERATIONS },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    usages,
  );
}

function completer(texte) {
  const octets = encodeur.encode(texte);
  if (octets.length >= TAILLE_BLOC) {
    throw new Error(`Prénom trop long (maximum ${TAILLE_BLOC - 1} octets).`);
  }
  const bloc = new Uint8Array(TAILLE_BLOC); // complété par des zéros
  bloc.set(octets);
  return bloc;
}

function retirerComplement(octets) {
  const fin = octets.indexOf(0);
  return decodeur.decode(fin === -1 ? octets : octets.subarray(0, fin));
}

/** Chiffre `texte` avec `code`. Renvoie { salt, iv, data } en base64. */
export async function chiffrer(texte, code) {
  const c = webcrypto();
  if (!normaliserCode(code)) throw new Error('Code vide.');
  const sel = c.getRandomValues(new Uint8Array(16));
  const iv = c.getRandomValues(new Uint8Array(12));
  const cle = await deriverCle(code, sel, ['encrypt']);
  const chiffre = await c.subtle.encrypt({ name: 'AES-GCM', iv }, cle, completer(texte));
  return {
    salt: versBase64(sel),
    iv: versBase64(iv),
    data: versBase64(new Uint8Array(chiffre)),
  };
}

/**
 * Déchiffre l'entrée { salt, iv, data } avec `code`.
 * Renvoie le texte clair, ou null si le code est faux (échec AES-GCM).
 */
export async function dechiffrer(code, { salt, iv, data }) {
  const c = webcrypto(); // une absence de Web Crypto doit remonter, pas passer pour un mauvais code
  if (!normaliserCode(code)) return null;
  try {
    const cle = await deriverCle(code, depuisBase64(salt), ['decrypt']);
    const clair = await c.subtle.decrypt(
      { name: 'AES-GCM', iv: depuisBase64(iv) },
      cle,
      depuisBase64(data),
    );
    return retirerComplement(new Uint8Array(clair));
  } catch {
    return null;
  }
}
