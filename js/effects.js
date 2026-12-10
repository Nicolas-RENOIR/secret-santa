// js/effects.js — ciel étoilé et neige, guirlande, confettis, sons (Web Audio).

const NS = 'http://www.w3.org/2000/svg';
const hasard = (min, max) => min + Math.random() * (max - min);

function svgEl(nom, attributs = {}, parent) {
  const el = document.createElementNS(NS, nom);
  for (const [k, v] of Object.entries(attributs)) el.setAttribute(k, v);
  if (parent) parent.appendChild(el);
  return el;
}

/* ═════════════ Ciel : étoiles + neige en 3 couches ═════════════ */

function spriteFlocon() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,.9)');
  grad.addColorStop(0.6, 'rgba(235,243,255,.35)');
  grad.addColorStop(1, 'rgba(235,243,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return c;
}

function spriteCristal() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.translate(32, 32);
  g.strokeStyle = 'rgba(255,255,255,.95)';
  g.lineCap = 'round';
  g.lineWidth = 3;
  g.shadowColor = 'rgba(200,225,255,.9)';
  g.shadowBlur = 5;
  for (let i = 0; i < 6; i++) {
    g.save();
    g.rotate((i * Math.PI) / 3);
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(0, -25);
    g.moveTo(0, -14); g.lineTo(-7, -21);
    g.moveTo(0, -14); g.lineTo(7, -21);
    g.moveTo(0, -7); g.lineTo(-4, -11);
    g.moveTo(0, -7); g.lineTo(4, -11);
    g.stroke();
    g.restore();
  }
  return c;
}

const COUCHES = [
  { densite: 0.00017, r: [0.6, 1.3], v: [12, 24], alpha: 0.5, vent: 0.35, para: 6 },
  { densite: 0.00009, r: [1.4, 2.5], v: [26, 46], alpha: 0.78, vent: 0.65, para: 16 },
  { densite: 0.000028, r: [3, 5.5], v: [48, 82], alpha: 0.95, vent: 1, para: 34, cristaux: 0.45 },
];

export function demarrerCiel(canvas, { reduit = false } = {}) {
  const ctx = canvas.getContext('2d');
  const rond = spriteFlocon();
  const cristal = spriteCristal();
  let w = 0, h = 0;
  let etoiles = [];
  let couches = [];
  let paraCible = 0, para = 0;
  let precedent = performance.now();

  function dimensionner() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const aire = w * h;
    etoiles = Array.from({ length: Math.min(220, Math.round(aire / 7000)) }, () => ({
      x: Math.random() * w,
      y: Math.pow(Math.random(), 1.6) * h * 0.75,
      r: hasard(0.4, 1.4),
      phase: Math.random() * Math.PI * 2,
      vitesse: hasard(0.6, 2.2),
      base: hasard(0.35, 0.85),
      eclat: Math.random() < 0.06,
    }));

    couches = COUCHES.map((c) => ({
      ...c,
      flocons: Array.from({ length: Math.min(260, Math.round(aire * c.densite)) }, () => nouveauFlocon(c, true)),
    }));
  }

  function nouveauFlocon(c, partout) {
    return {
      x: Math.random() * w,
      y: partout ? Math.random() * h : hasard(-40, -10),
      r: hasard(c.r[0], c.r[1]),
      v: hasard(c.v[0], c.v[1]),
      phase: Math.random() * Math.PI * 2,
      freq: hasard(0.4, 1.3),
      amp: hasard(6, 22),
      rot: Math.random() * Math.PI,
      vrot: hasard(-0.8, 0.8),
      cristal: c.cristaux ? Math.random() < c.cristaux : false,
    };
  }

  function dessinerEtoiles(t) {
    for (const e of etoiles) {
      const a = reduit ? e.base : e.base + Math.sin(t * e.vitesse + e.phase) * 0.35;
      ctx.globalAlpha = Math.max(0.05, Math.min(1, a));
      ctx.fillStyle = '#fffbe8';
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fill();
      if (e.eclat) {
        ctx.strokeStyle = 'rgba(255,248,220,.8)';
        ctx.lineWidth = 0.8;
        const l = e.r * 5 * (0.7 + 0.3 * Math.sin(t * 2 + e.phase));
        ctx.beginPath();
        ctx.moveTo(e.x - l, e.y); ctx.lineTo(e.x + l, e.y);
        ctx.moveTo(e.x, e.y - l); ctx.lineTo(e.x, e.y + l);
        ctx.stroke();
      }
    }
  }

  const vent = (t) => 16 + 22 * Math.sin(t * 0.13) + 10 * Math.sin(t * 0.41 + 2);

  function image(maintenant) {
    const dt = Math.min(0.05, (maintenant - precedent) / 1000);
    precedent = maintenant;
    const t = maintenant / 1000;
    para += (paraCible - para) * 0.04;

    ctx.clearRect(0, 0, w, h);
    dessinerEtoiles(t);

    const v = vent(t);
    for (const c of couches) {
      ctx.globalAlpha = c.alpha;
      const decalage = para * c.para;
      for (const f of c.flocons) {
        f.y += f.v * dt;
        f.x += (v * c.vent + Math.sin(t * f.freq + f.phase) * f.amp) * dt;
        if (f.y > h + 12) Object.assign(f, nouveauFlocon(c, false));
        if (f.x > w + 20) f.x -= w + 40;
        else if (f.x < -20) f.x += w + 40;
        const x = f.x + decalage;
        if (f.cristal) {
          f.rot += f.vrot * dt;
          const s = f.r * 3.2;
          ctx.save();
          ctx.translate(x, f.y);
          ctx.rotate(f.rot);
          ctx.drawImage(cristal, -s, -s, s * 2, s * 2);
          ctx.restore();
        } else {
          const s = f.r * 2;
          ctx.drawImage(rond, x - s, f.y - s, s * 2, s * 2);
        }
      }
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(image);
  }

  dimensionner();
  let attente;
  window.addEventListener('resize', () => {
    clearTimeout(attente);
    attente = setTimeout(() => {
      dimensionner();
      if (reduit) dessinerEtoiles(0);
    }, 150);
  });

  if (reduit) {
    dessinerEtoiles(0); // ciel fixe, sans neige
    return;
  }
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') paraCible = e.clientX / w - 0.5;
  }, { passive: true });
  requestAnimationFrame(image);
}

/* ═════════════ Guirlande lumineuse ═════════════ */

const COULEURS_AMPOULES = ['#ff4d6d', '#ffd166', '#5ee6a0', '#ffb3c6', '#7fd3f7'];

export function creerGuirlande(svg) {
  let allumee = false;

  function construire() {
    const w = svg.clientWidth || window.innerWidth;
    const h = svg.clientHeight || 64;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.replaceChildren();

    const defs = svgEl('defs', {}, svg);
    COULEURS_AMPOULES.forEach((c, i) => {
      const g = svgEl('radialGradient', { id: `g-halo-${i}` }, defs);
      svgEl('stop', { offset: '0', 'stop-color': c, 'stop-opacity': '.85' }, g);
      svgEl('stop', { offset: '.45', 'stop-color': c, 'stop-opacity': '.3' }, g);
      svgEl('stop', { offset: '1', 'stop-color': c, 'stop-opacity': '0' }, g);
    });

    // Fil : festons entre des crochets réguliers.
    const nb = Math.max(2, Math.round(w / 240));
    const largeur = (w + 40) / nb;
    const creux = h * 0.42;
    let d = `M -20 6`;
    for (let i = 0; i < nb; i++) {
      const x0 = -20 + i * largeur;
      d += ` Q ${x0 + largeur / 2} ${6 + creux * 2} ${x0 + largeur} 6`;
    }
    const fil = svgEl('path', { d, class: 'g-fil' }, svg);
    svgEl('path', { d, class: 'g-fil-reflet', transform: 'translate(0 -1)' }, svg);

    const longueur = fil.getTotalLength();
    const pas = w < 600 ? 40 : 52;
    const nbAmpoules = Math.floor(longueur / pas);
    for (let i = 0; i < nbAmpoules; i++) {
      const l = pas * (i + 0.5);
      const p = fil.getPointAtLength(l);
      const p2 = fil.getPointAtLength(Math.min(longueur, l + 1));
      const pente = (Math.atan2(p2.y - p.y, p2.x - p.x) * 180) / Math.PI;
      const k = i % COULEURS_AMPOULES.length;
      const couleur = COULEURS_AMPOULES[k];
      const position = svgEl('g', { transform: `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${(pente * 0.5).toFixed(1)})` }, svg);
      const a = svgEl('g', { class: 'g-ampoule' }, position);
      a.style.setProperty('--b', `${hasard(2.4, 3.8).toFixed(2)}s`);
      a.style.setProperty('--d', `${Math.round(i * 75)}ms`);
      a.style.setProperty('--s', `${hasard(1.4, 3).toFixed(2)}s`);
      svgEl('circle', { class: 'g-halo', cx: 0, cy: 13, r: 17, fill: `url(#g-halo-${k})` }, a);
      svgEl('rect', { x: -3.2, y: -1, width: 6.4, height: 6.5, rx: 1.5, fill: '#1d3d2c' }, a);
      svgEl('ellipse', { cx: 0, cy: 13, rx: 5.2, ry: 8, fill: '#33405c' }, a);
      svgEl('ellipse', { class: 'g-verre-allume', cx: 0, cy: 13, rx: 5.2, ry: 8, fill: couleur }, a);
      svgEl('ellipse', { cx: -1.8, cy: 10, rx: 1.4, ry: 2.6, fill: '#fff', opacity: '.55' }, a);
    }
  }

  construire();
  let attente;
  let largeurPrecedente = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === largeurPrecedente) return; // la barre d'adresse mobile change la hauteur
    largeurPrecedente = window.innerWidth;
    clearTimeout(attente);
    attente = setTimeout(() => {
      construire();
      if (allumee) svg.classList.add('instant');
    }, 200);
  });

  return {
    /** Allume ampoule par ampoule (ou d'un coup avec instant). */
    allumer({ instant = false } = {}) {
      if (instant) svg.classList.add('instant');
      if (allumee) return;
      allumee = true;
      svg.classList.add('allumee');
    },
  };
}

/* ═════════════ Confettis et étoiles dorées ═════════════ */

const COULEURS_CONFETTIS = ['#d7263d', '#f2c14e', '#2e8b5e', '#fff4e0', '#f4b6c2', '#ffd166', '#8c1c2b', '#7fd3f7'];

function cheminEtoile(ctx, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rayon = i % 2 === 0 ? r : r * 0.45;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    ctx.lineTo(Math.cos(a) * rayon, Math.sin(a) * rayon);
  }
  ctx.closePath();
}

export function creerConfettis(canvas) {
  const ctx = canvas.getContext('2d');
  let w = 0, h = 0;
  let particules = [];
  let enCours = false;
  let precedent = 0;
  let pluieJusqua = 0;

  function dimensionner() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  dimensionner();
  window.addEventListener('resize', dimensionner);

  function particule(x, y, angle, vitesse, type) {
    return {
      x, y, type,
      vx: Math.cos(angle) * vitesse,
      vy: Math.sin(angle) * vitesse,
      rot: Math.random() * Math.PI * 2,
      vrot: hasard(-8, 8),
      flip: Math.random() * Math.PI * 2,
      vflip: hasard(6, 14),
      taille: type === 'etoile' ? hasard(5, 11) : type === 'paillette' ? hasard(1.5, 3) : hasard(6, 11),
      couleur: type === 'papier' ? COULEURS_CONFETTIS[(Math.random() * COULEURS_CONFETTIS.length) | 0] : '#f2c14e',
      vie: 0,
      duree: hasard(3.2, 5.2),
    };
  }

  function boucle(maintenant) {
    const dt = Math.min(0.033, (maintenant - precedent) / 1000);
    precedent = maintenant;
    ctx.clearRect(0, 0, w, h);

    if (maintenant < pluieJusqua && Math.random() < 0.55) {
      const p = particule(Math.random() * w, -12, Math.PI / 2, hasard(40, 110), Math.random() < 0.7 ? 'etoile' : 'paillette');
      p.duree = hasard(4, 6);
      particules.push(p);
    }

    for (const p of particules) {
      p.vie += dt;
      const frein = p.type === 'papier' ? 2.4 : 1.6;
      p.vx *= 1 - frein * dt;
      p.vy *= 1 - frein * dt;
      p.vy += (p.type === 'papier' ? 520 : 380) * dt;
      if (p.type === 'papier') p.vx += Math.sin(p.vie * 4 + p.flip) * 40 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      p.flip += p.vflip * dt;

      const fin = p.duree - p.vie;
      ctx.globalAlpha = Math.max(0, Math.min(1, fin / 0.8));
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.type === 'papier') {
        const c = Math.cos(p.flip);
        ctx.scale(1, c);
        ctx.fillStyle = p.couleur;
        ctx.fillRect(-p.taille / 2, -p.taille * 0.3, p.taille, p.taille * 0.6);
        if (c < 0) {
          ctx.fillStyle = 'rgba(0,0,0,.18)';
          ctx.fillRect(-p.taille / 2, -p.taille * 0.3, p.taille, p.taille * 0.6);
        }
      } else if (p.type === 'etoile') {
        const s = 0.8 + 0.25 * Math.sin(p.vie * 10 + p.flip);
        ctx.scale(s, s);
        ctx.shadowColor = 'rgba(255,220,120,.9)';
        ctx.shadowBlur = 8;
        ctx.fillStyle = '#f7cf5c';
        cheminEtoile(ctx, p.taille);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#fff6d0';
        cheminEtoile(ctx, p.taille * 0.4);
        ctx.fill();
      } else {
        ctx.fillStyle = '#fff3c4';
        ctx.beginPath();
        ctx.arc(0, 0, p.taille, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    particules = particules.filter((p) => p.vie < p.duree && p.y < h + 40);

    if (particules.length || maintenant < pluieJusqua) {
      requestAnimationFrame(boucle);
    } else {
      enCours = false;
      ctx.clearRect(0, 0, w, h);
    }
  }

  function demarrer() {
    if (enCours) return;
    enCours = true;
    precedent = performance.now();
    requestAnimationFrame(boucle);
  }

  return {
    /** Explosion de confettis, étoiles et paillettes depuis (x, y). */
    explosion(x, y, nombre = 170) {
      for (let i = 0; i < nombre; i++) {
        const angle = -Math.PI / 2 + hasard(-1, 1) * 1.15;
        const r = Math.random();
        const type = r < 0.62 ? 'papier' : r < 0.85 ? 'etoile' : 'paillette';
        particules.push(particule(x, y, angle, hasard(380, 1050), type));
      }
      // deux petits canons latéraux
      for (let i = 0; i < 40; i++) {
        particules.push(particule(0, h * 0.75, hasard(-1.25, -0.75), hasard(700, 1150), 'papier'));
        particules.push(particule(w, h * 0.75, Math.PI - hasard(-1.25, -0.75), hasard(700, 1150), 'papier'));
      }
      demarrer();
    },
    /** Petite gerbe d'étincelles dorées, dans toutes les directions. */
    etincelles(x, y, nombre = 46) {
      for (let i = 0; i < nombre; i++) {
        const p = particule(x, y, Math.random() * Math.PI * 2, hasard(160, 520), Math.random() < 0.6 ? 'etoile' : 'paillette');
        p.taille *= 0.8;
        p.duree = hasard(1, 1.8);
        particules.push(p);
      }
      demarrer();
    },
    /** Pluie d'étoiles dorées pendant `duree` ms. */
    pluie(duree = 3000) {
      pluieJusqua = performance.now() + duree;
      demarrer();
    },
    arreter() {
      particules = [];
      pluieJusqua = 0;
    },
  };
}

/* ═════════════ Sons (Web Audio, aucun fichier) ═════════════ */
// Le son est toujours actif. Les navigateurs exigent un geste de l'utilisateur
// avant de jouer du son : le contexte audio est créé au premier toucher / clic /
// touche (voir son.deverrouiller), et les sons demandés avant restent muets.

let audio = null;
let maitre = null;

function contexte() {
  if (!audio) return null;
  if (audio.state !== 'running') audio.resume().catch(() => {});
  return audio;
}

function cloche(c, frequence, debut, duree, volume) {
  const partiels = [[1, 1], [2, 0.4], [3.01, 0.22], [4.2, 0.1]];
  for (const [mult, g] of partiels) {
    const o = c.createOscillator();
    const v = c.createGain();
    o.type = 'sine';
    o.frequency.value = frequence * mult;
    v.gain.setValueAtTime(0.0001, debut);
    v.gain.exponentialRampToValueAtTime(volume * g, debut + 0.008);
    v.gain.exponentialRampToValueAtTime(0.0001, debut + duree / mult ** 0.5);
    o.connect(v).connect(maitre);
    o.start(debut);
    o.stop(debut + duree + 0.1);
  }
}

function note(c, type, f0, f1, debut, duree, volume) {
  const o = c.createOscillator();
  const v = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, debut);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, debut + duree);
  v.gain.setValueAtTime(0.0001, debut);
  v.gain.exponentialRampToValueAtTime(volume, debut + 0.01);
  v.gain.exponentialRampToValueAtTime(0.0001, debut + duree);
  o.connect(v).connect(maitre);
  o.start(debut);
  o.stop(debut + duree + 0.05);
}

export const son = {
  /** À appeler depuis un geste de l'utilisateur (exigence des navigateurs, iOS compris). */
  deverrouiller() {
    if (!audio) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audio = new AC();
      maitre = audio.createGain();
      maitre.gain.value = 0.5;
      maitre.connect(audio.destination);
      // Un son vide joué pendant le geste débloque l'audio sur iOS.
      const vide = audio.createBufferSource();
      vide.buffer = audio.createBuffer(1, 1, 22050);
      vide.connect(audio.destination);
      vide.start(0);
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
  },
  tic() {
    const c = contexte();
    if (!c) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    const filtre = c.createBiquadFilter();
    const v = c.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(hasard(1900, 2300), t);
    o.frequency.exponentialRampToValueAtTime(700, t + 0.03);
    filtre.type = 'lowpass';
    filtre.frequency.value = 3200;
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(0.16, t + 0.002);
    v.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    o.connect(filtre).connect(v).connect(maitre);
    o.start(t);
    o.stop(t + 0.06);
  },
  /** Grelots de traîneau : le bon code est accepté. */
  grelots() {
    const c = contexte();
    if (!c) return;
    const t = c.currentTime + 0.02;
    for (let i = 0; i < 14; i++) {
      cloche(c, hasard(2400, 3800), t + i * 0.055 + hasard(0, 0.02), 0.35, 0.05);
    }
    cloche(c, 1568, t + 0.1, 1.2, 0.1);
    cloche(c, 2093, t + 0.32, 1.4, 0.1);
  },
  /** Petit « bloup » doux : mauvais code. */
  erreur() {
    const c = contexte();
    if (!c) return;
    const t = c.currentTime + 0.01;
    note(c, 'triangle', 420, 390, t, 0.16, 0.16);
    note(c, 'triangle', 330, 260, t + 0.15, 0.3, 0.16);
  },
  /** Montée magique : l'étiquette s'envole, la roue arrive. */
  envol() {
    const c = contexte();
    if (!c) return;
    const t = c.currentTime + 0.01;
    note(c, 'sine', 300, 1400, t, 0.55, 0.12);
    [1568, 2093, 2637, 3136, 4186].forEach((f, i) => cloche(c, f, t + 0.25 + i * 0.09, 0.8, 0.06));
  },
  carillon() {
    const c = contexte();
    if (!c) return;
    const t = c.currentTime + 0.02;
    [1318.5, 1568, 2093, 2637].forEach((f, i) => cloche(c, f, t + i * 0.12, 1.8, 0.2));
    cloche(c, 1046.5, t + 0.5, 2.4, 0.16);
  },
  ouverture() {
    const c = contexte();
    if (!c) return;
    const t = c.currentTime + 0.01;
    note(c, 'sine', 260, 980, t, 0.18, 0.25);
    [2093, 2637, 3136, 4186, 3136, 4186].forEach((f, i) => cloche(c, f, t + 0.15 + i * 0.07, 0.9, 0.07));
  },
};
