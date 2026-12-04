// "Name that call" — match bird calls to the right bird, 10 rounds, stickers at the end.
import { nearby, sounds } from '../api.js';
import { store, here } from '../store.js';
import { esc, $, $$, loader, empty, icon, stamp, confetti, sticker } from '../ui.js';

const ROUNDS = 10;
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => a.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
const head = '<div class="page-head"><div><h1>Name that call</h1><p class="sub">listen · guess · collect stickers</p></div></div>';
const choice = b => `<button class="choice" data-id="${b.id}"><span class="ph">${b.photo ? `<img src="${esc(b.photo)}" alt="">` : ''}</span><b>${esc(b.common)}</b></button>`;

export async function render(el) {
  el.innerHTML = loader('Tuning in…');
  const spot = await here();
  const near = spot ? (await nearby({ ...spot, radius: 25 }).catch(() => [])).slice(0, 40) : [];
  const mine = [...new Map(store.get().entries.map(e => [e.taxon_id, { id: e.taxon_id, common: e.common, sci: e.sci, photo: e.photo }])).values()];
  const ok = { near: near.length >= 4, mine: mine.length >= 4 };
  const audio = new Audio();
  let alive = true, mode = ok.near ? 'near' : 'mine';
  let pool, used, score, streak, round, target, answered, lastPhoto;

  const setPlaying = on => { const b = $('.listen', el); if (b) { b.classList.toggle('playing', on); b.innerHTML = icon(on ? 'pause' : 'play'); } };
  audio.onplaying = () => setPlaying(true);
  audio.onpause = audio.onended = () => setPlaying(false);

  function intro() {
    if (!ok.near && !ok.mine) {
      el.innerHTML = `${head}<div class="card quiz-intro"><p>We need a few birds to quiz you on. Share your location on the Nearby page, or catalogue at least 4 birds in your notebook.</p><a class="btn" href="#/">Find birds near you</a></div>`;
      return;
    }
    const chip = (m, label) => `<button class="chip" data-mode="${m}" aria-pressed="${mode === m}" ${ok[m] ? '' : 'disabled'}>${label}</button>`;
    el.innerHTML = `${head}<div class="card quiz-intro">
      <p>Ten bird calls. Listen closely, then pick who's singing.</p>
      <div class="chips">${chip('near', 'Birds near us')}${chip('mine', 'Our notebook')}</div>
      <p class="muted">Best score: <b>${store.get().quizBest}</b> / ${ROUNDS}</p>
      <button class="btn rust big" data-start>${icon('play')} Start</button></div>`;
  }

  async function nextRound() {
    audio.pause();
    if (round >= ROUNDS) return finish();
    el.innerHTML = loader('Finding a song…');
    let clips = [];
    for (let i = 0; i < 6 && !clips.length; i++) {
      const left = pool.filter(b => !used.has(b.id));
      if (!left.length) break;
      target = pick(left); used.add(target.id);
      clips = await sounds(target.id).catch(() => []);
    }
    if (!alive) return;
    if (!clips.length) {
      if (round) return finish();
      el.innerHTML = `${empty("Couldn't find any recordings right now — try again in a bit.")}<p class="quiz-row"><button class="btn ghost" data-intro>Back</button></p>`;
      return;
    }
    round++; answered = false;
    const clip = pick(clips);
    const choices = shuffle([target, ...shuffle(pool.filter(b => b.id !== target.id)).slice(0, 3)]);
    el.innerHTML = `<div class="quiz">
      <div class="quiz-top"><span class="sci">Call ${round} of ${ROUNDS}</span>${streak > 1 ? `<span class="streak">${streak} in a row!</span>` : ''}</div>
      <div class="progress"><i style="width:${(round - 1) / ROUNDS * 100}%"></i></div>
      <button class="listen" aria-label="Play the call">${icon('play')}</button>
      <p class="hint">Who's singing?</p>
      <div class="choices">${choices.map(choice).join('')}</div>
      <div class="quiz-row quiz-next"></div>
      <p class="credit">${esc(clip.credit || '')}${clip.place ? ` · ${esc(clip.place)}` : ''}</p>
    </div>`;
    audio.src = clip.url;
    audio.play().catch(() => {});
  }

  function answer(c) {
    if (answered) return;
    answered = true;
    const right = $(`.choice[data-id="${target.id}"]`, el);
    $('.choices', el).classList.add('done');
    $$('.choice', el).forEach(b => (b.disabled = true));
    if (c === right) {
      score++; streak++; lastPhoto = target.photo;
      c.classList.add('right');
      stamp(c, 'Yes!', { rot: -10 }).classList.add('ok');
      confetti(14);
    } else {
      streak = 0;
      c.classList.add('wrong'); right.classList.add('right');
      stamp(right, 'This one', { rot: 8 });
    }
    $('.progress i', el).style.width = `${round / ROUNDS * 100}%`;
    $('.quiz-next', el).innerHTML = `<button class="btn" data-next>${round < ROUNDS ? 'Next call' : 'See my score'}</button>`;
  }

  function finish() {
    audio.pause();
    const total = round, isBest = score > store.get().quizBest;
    if (isBest) store.set({ quizBest: score });
    const r = score / Math.max(total, 1);
    const [title, msg] = r === 1 && total === ROUNDS ? ['Golden Feather', 'Every single call. You’re a natural.']
      : r >= .7 ? ['Sharp Ears', 'Those ears are well tuned.'] : ['Keep listening', 'Every listen makes the next one easier.'];
    el.innerHTML = `${head}<div class="card quiz-end">
      <p class="sci">your score</p>
      <div class="score">${score}<small>/${total}</small></div>
      <h2>${title}</h2><p class="muted">${msg}</p>
      <div class="quiz-row"><button class="btn rust" data-again>Play again</button><button class="btn ghost" data-intro>Change mode</button></div>
    </div>`;
    if (isBest) stamp($('.quiz-end', el), 'New best!', { x: '78%', y: '18%', rot: 14 });
    sticker({ img: lastPhoto || target?.photo, kicker: isBest ? 'New best score!' : `${score} of ${total} right`, title });
  }

  el.onclick = e => {
    const t = e.target.closest('[data-mode], [data-start], [data-again], [data-intro], [data-next], .listen, .choice');
    if (!t) return;
    const d = t.dataset;
    if (d.mode) { mode = d.mode; $$('[data-mode]', el).forEach(c => c.setAttribute('aria-pressed', c === t)); }
    else if ('start' in d || 'again' in d) {
      audio.src = SILENT; audio.play().catch(() => {});   // unlock audio inside the tap (iOS)
      pool = mode === 'near' ? near : mine; used = new Set(); score = streak = round = 0; lastPhoto = null;
      nextRound();
    }
    else if ('intro' in d) intro();
    else if ('next' in d) nextRound();
    else if (t.matches('.listen')) audio.paused ? audio.play().catch(() => {}) : audio.pause();
    else answer(t);
  };

  intro();
  return () => { alive = false; audio.pause(); audio.removeAttribute('src'); };
}
