// js/wheel.js — la roue des prénoms.
//
// L'angle final est calculé à partir du résultat déchiffré : la roue s'arrête
// toujours sur le bon prénom, avec un décalage aléatoire dans le segment.

const NS = 'http://www.w3.org/2000/svg';
const R = 200; // rayon des segments (viewBox -250..250)
const CENTRE_POINTEUR = -236;

const STYLES = [
  { fond: 'url(#g-rouge)', texte: '#fff4e0', contour: '#8c1c2b' },
  { fond: 'url(#g-creme)', texte: '#8c1c2b', contour: '#fff4e0' },
  { fond: 'url(#g-vert)', texte: '#fff4e0', contour: '#124a31' },
];

function el(nom, attributs = {}, parent) {
  const e = document.createElementNS(NS, nom);
  for (const [k, v] of Object.entries(attributs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

/** Point à `angle` degrés (0 = en haut, sens horaire) et `rayon`. */
function point(angle, rayon) {
  const a = (angle * Math.PI) / 180;
  return [rayon * Math.sin(a), -rayon * Math.cos(a)];
}

function cheminSegment(debut, fin) {
  if (fin - debut >= 360) return `M0 ${-R} A${R} ${R} 0 1 1 0 ${R} A${R} ${R} 0 1 1 0 ${-R}Z`;
  const [x0, y0] = point(debut, R);
  const [x1, y1] = point(fin, R);
  const grand = fin - debut > 180 ? 1 : 0;
  return `M0 0 L${x0.toFixed(2)} ${y0.toFixed(2)} A${R} ${R} 0 ${grand} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}Z`;
}

function cheminEtoile(cy) {
  // Étoile à 5 branches, une pointe vers le bas (allongée) qui désigne le segment.
  const pts = [];
  for (let k = 0; k < 10; k++) {
    const angle = 36 + k * 36;
    let rayon = k % 2 === 0 ? 30 : 13;
    if (angle === 180) rayon = 50;
    const [x, y] = point(angle, rayon);
    pts.push(`${x.toFixed(2)} ${(y + cy).toFixed(2)}`);
  }
  return `M${pts.join(' L')}Z`;
}

function couleurs(n) {
  const c = Array.from({ length: n }, (_, i) => i % 3);
  if (n > 1 && n % 3 === 1) c[n - 1] = 1; // évite deux segments voisins identiques
  return c;
}

export class Roue {
  constructor(svg, { reduit = false, onTic = () => {} } = {}) {
    this.svg = svg;
    this.rotor = svg.querySelector('#roue-rotor');
    this.pointeur = svg.querySelector('#roue-pointeur');
    this.reduit = reduit;
    this.onTic = onTic;
    this.angle = 0;
    this.noms = [];
    this.segments = new Map();
    this.pointeurAngle = 0;
    this.pointeurVitesse = 0;
    this.dernierTic = 0;

    this.construireAmpoules();
    this.pointeur.replaceChildren();
    el('path', { d: cheminEtoile(CENTRE_POINTEUR), fill: 'url(#g-or-pointeur)', stroke: '#8a6418', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, this.pointeur);
    el('circle', { cx: 0, cy: CENTRE_POINTEUR, r: 7.5, fill: '#d7263d', stroke: '#fff4e0', 'stroke-width': 2 }, this.pointeur);
    el('circle', { cx: -9, cy: CENTRE_POINTEUR - 10, r: 3.5, fill: '#fff', opacity: 0.7 }, this.pointeur);
  }

  construireAmpoules() {
    const groupe = this.svg.querySelector('#roue-ampoules');
    groupe.replaceChildren();
    const nb = 24;
    for (let i = 0; i < nb; i++) {
      const [x, y] = point((i * 360) / nb, 218);
      const g = el('g', { class: 'r-ampoule' }, groupe);
      g.style.setProperty('--k', i % 3);
      el('circle', { class: 'r-halo', cx: x, cy: y, r: 13, fill: 'url(#g-halo)' }, g);
      el('circle', { class: 'r-verre', cx: x, cy: y, r: 5.5, stroke: '#8a6418', 'stroke-width': 1.2 }, g);
    }
  }

  /** Dessine les segments pour la liste de prénoms. */
  definirNoms(noms) {
    this.noms = noms;
    this.segments.clear();
    this.rotor.replaceChildren();
    this.svg.classList.remove('resultat', 'tourne');
    const n = noms.length;
    const pas = 360 / n;
    const styles = couleurs(n);

    noms.forEach((nom, i) => {
      const style = STYLES[styles[i]];
      const g = el('g', { class: 'segment' }, this.rotor);
      const d = cheminSegment(i * pas, (i + 1) * pas);
      el('path', { d, fill: style.fond, stroke: '#8a6418', 'stroke-width': 1.5 }, g);
      el('path', { d, class: 'eclat', fill: '#ffe29a', 'fill-opacity': 0.22, stroke: '#ffe29a', 'stroke-width': 7, 'stroke-linejoin': 'round' }, g);

      const milieu = i * pas + pas / 2;
      const longueurDispo = 128;
      const hauteurDispo = n > 1 ? 2 * Math.PI * 125 / n * 0.62 : 60;
      const taille = Math.max(13, Math.min(32, longueurDispo / (Math.max(nom.length, 3) * 0.56), hauteurDispo));
      const texte = el('text', {
        x: n > 1 ? 182 : 0,
        y: 0,
        transform: n > 1 ? `rotate(${(milieu - 90).toFixed(2)})` : '',
        'text-anchor': n > 1 ? 'end' : 'middle',
        'dominant-baseline': 'central',
        'font-size': taille.toFixed(1),
        fill: style.texte,
        stroke: style.contour,
        'stroke-width': 0.6,
        'paint-order': 'stroke',
      }, g);
      if (n === 1) texte.setAttribute('y', '-110');
      texte.textContent = nom;
      this.segments.set(nom, g);
    });

    // Picots dorés aux frontières des segments.
    if (n > 1) {
      for (let i = 0; i < n; i++) {
        const [x, y] = point(i * pas, 190);
        el('circle', { cx: x, cy: y, r: 4.5, fill: '#ffe9a8', stroke: '#a87a1c', 'stroke-width': 1.5 }, this.rotor);
      }
    }
    this.appliquerAngle();
  }

  appliquerAngle() {
    this.rotor.setAttribute('transform', `rotate(${this.angle.toFixed(3)})`);
  }

  appliquerPointeur() {
    this.pointeur.setAttribute('transform', `rotate(${this.pointeurAngle.toFixed(2)} 0 ${CENTRE_POINTEUR})`);
  }

  /** Le picot frappe le pointeur : petit coup vers la gauche, puis ressort. */
  taper(maintenant) {
    this.pointeurAngle = Math.min(this.pointeurAngle, -17);
    this.pointeurVitesse = Math.min(this.pointeurVitesse, -60);
    if (maintenant - this.dernierTic > 32) {
      this.dernierTic = maintenant;
      this.onTic();
    }
  }

  animerPointeur(dt) {
    // Ressort amorti
    const acc = -420 * this.pointeurAngle - 16 * this.pointeurVitesse;
    this.pointeurVitesse += acc * dt;
    this.pointeurAngle += this.pointeurVitesse * dt;
    this.appliquerPointeur();
  }

  /** Fait tourner la roue jusqu'à `nom`. Renvoie une promesse résolue à l'arrêt. */
  tournerVers(nom) {
    const n = this.noms.length;
    const k = this.noms.indexOf(nom);
    if (k < 0) return Promise.reject(new Error('Prénom absent de la roue'));
    const pas = 360 / n;

    // Angle (repère de la roue) qui doit se trouver sous le pointeur à l'arrêt.
    const cible = k * pas + pas * (0.15 + Math.random() * 0.7);
    const debut = this.angle;
    const tours = this.reduit ? 0 : 6 + Math.floor(Math.random() * 2);
    let delta = (360 - cible - (debut % 360)) % 360;
    if (delta < 0) delta += 360;
    const fin = debut + tours * 360 + delta;
    const duree = this.reduit ? 600 : 5400 + Math.random() * 600;
    const easing = this.reduit
      ? (t) => 1 - (1 - t) ** 2
      : (t) => 1 - (1 - t) ** 4; // quartique : départ fougueux, longue approche

    this.svg.classList.remove('resultat');
    this.svg.classList.add('tourne');

    return new Promise((resolve) => {
      const t0 = performance.now();
      let precedent = t0;
      let cran = Math.floor(debut / pas);
      let fini = false;

      const image = (maintenant) => {
        const dt = Math.min(0.033, (maintenant - precedent) / 1000);
        precedent = maintenant;
        if (!fini) {
          const t = Math.min(1, (maintenant - t0) / duree);
          this.angle = debut + (fin - debut) * easing(t);
          this.appliquerAngle();
          const nouveauCran = Math.floor(this.angle / pas);
          if (nouveauCran !== cran && n > 1) {
            cran = nouveauCran;
            if (!this.reduit) this.taper(maintenant);
          }
          if (t >= 1) {
            fini = true;
            this.angle = fin % 360;
            this.appliquerAngle();
            this.svg.classList.remove('tourne');
            resolve();
          }
        }
        if (!this.reduit) this.animerPointeur(dt);
        const repos = Math.abs(this.pointeurAngle) < 0.05 && Math.abs(this.pointeurVitesse) < 0.5;
        if (!fini || (!this.reduit && !repos)) requestAnimationFrame(image);
      };
      requestAnimationFrame(image);
    });
  }

  /** Met en valeur le segment gagnant. */
  surligner(nom) {
    for (const [n, g] of this.segments) g.classList.toggle('gagnant', n === nom);
    this.svg.classList.add('resultat');
  }
}
