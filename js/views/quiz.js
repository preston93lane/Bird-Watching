// Three games, 10 rounds each, local or worldwide birds, stickers at the end.
// call: hear a call, pick the bird · photo: see a bird, pick its name · song: see a bird, pick its call.
import { nearby, worldwide, sounds, taxon } from '../api.js';
import { store, here } from '../store.js';
import { esc, $, $$, loader, empty, icon, stamp, confetti, sticker } from '../ui.js';

const ROUNDS = 10;
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => a.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
const GAMES = {
  call: { name: 'Name that call', tab: 'Call → bird', sub: 'listen · guess · collect stickers', about: "Ten bird calls. Listen closely, then pick who's singing.",
    best: 'quizBest', unit: 'Call', next: 'Next call', good: ['Sharp Ears', 'Those ears are well tuned.'], low: ['Keep listening', 'Every listen makes the next one easier.'] },
  photo: { name: 'Name that bird', tab: 'Photo → name', sub: 'look · guess · collect stickers', about: "Ten photos. Look closely, then pick the bird's name.",
    best: 'photoBest', unit: 'Bird', next: 'Next bird', good: ['Sharp Eyes', 'You really know your birds.'], low: ['Keep looking', 'Every bird makes the next one easier.'] },
  song: { name: 'Find its call', tab: 'Photo → call', sub: 'look · listen · match', about: 'Ten photos. Listen to the calls, then pick the one that belongs to the bird.',
    best: 'songBest', unit: 'Bird', next: 'Next bird', good: ['Perfect Match', 'You know who sings what.'], low: ['Keep listening', 'Every listen makes the next one easier.'] },
};
const choice = b => `<button class="choice" data-id="${b.id}"><span class="ph">${b.photo ? `<img src="${esc(b.photo)}" alt="">` : ''}</span><b>${esc(b.common)}</b></button>`;
const nameOnly = b => `<button class="choice" data-id="${b.id}"><b>${esc(b.common)}</b></button>`;
const credit = c => `${esc(c.credit || '')}${c.place ? ` · ${esc(c.place)}` : ''}`;

export async function render(el) {
  el.innerHTML = loader('Tuning in…');
  const spot = await here();
  const near = spot ? (await nearby({ ...spot, radius: 25 }).catch(() => [])).slice(0, 40) : [];
  const mine = [...new Map(store.get().entries.map(e => [e.taxon_id, { id: e.taxon_id, common: e.common, sci: e.sci, photo: e.photo }])).values()];
  const ok = { near: near.length >= 4, world: true, mine: mine.length >= 4 };
  const audio = new Audio();
  let alive = true, mode = ok.near ? 'near' : 'world', game = 'call';
  let pool, used, score, streak, round, target, answered, lastPhoto;
  let shot, songs, song;   // photo games: the photo, the song options, and the song button last tapped
  const head = () => `<div class="page-head"><div><h1>${GAMES[game].name}</h1><p class="sub">${GAMES[game].sub}</p></div></div>`;
  const top = () => `<div class="quiz-top"><span class="sci">${GAMES[game].unit} ${round} of ${ROUNDS}</span>${streak > 1 ? `<span class="streak">${streak} in a row!</span>` : ''}</div>
      <div class="progress"><i style="width:${(round - 1) / ROUNDS * 100}%"></i></div>`;

  const setPlaying = on => $$('.listen', el).forEach(b => { const p = on && b.closest('.song') === song; b.classList.toggle('playing', p); b.innerHTML = icon(p ? 'pause' : 'play'); });
  audio.onplaying = () => setPlaying(true);
  audio.onpause = audio.onended = () => setPlaying(false);

  function intro() {
    const chip = (m, label) => `<button class="chip" data-mode="${m}" aria-pressed="${mode === m}" ${ok[m] ? '' : 'disabled'}>${label}</button>`;
    const g = GAMES[game];
    el.innerHTML = `${head()}<div class="card quiz-intro">
      <div class="chips">${Object.entries(GAMES).map(([k, v]) => `<button class="chip" data-game="${k}" aria-pressed="${game === k}">${v.tab}</button>`).join('')}</div>
      <p>${g.about}</p>
      <div class="chips">${chip('near', 'Local birds')}${chip('world', 'Worldwide')}${chip('mine', 'Our notebook')}</div>
      <p class="muted">Best score: <b>${store.get()[g.best]}</b> / ${ROUNDS}</p>
      <button class="btn rust big" data-start>${icon('play')} Start</button></div>`;
  }

  async function start() {
    el.innerHTML = loader('Gathering birds…');
    pool = mode === 'world' ? await worldwide().catch(() => []) : mode === 'near' ? near : mine;
    used = new Set(); score = streak = round = 0; lastPhoto = null;
    nextRound();
  }

  async function nextRound() {
    audio.pause();
    if (round >= ROUNDS) return finish();
    el.innerHTML = loader(game === 'photo' ? 'Finding a bird…' : 'Finding a song…');
    let clip, others;
    for (let i = 0; i < 6; i++) {
      const left = pool.filter(b => !used.has(b.id));
      if (!left.length || pool.length < 4) break;
      target = pick(left); used.add(target.id);
      others = shuffle(pool.filter(b => b.id !== target.id)).slice(0, 3);
      if (game === 'photo') break;
      clip = pick(await sounds(target.id).catch(() => []));
      if (!clip) continue;
      if (game === 'call') break;
      const clips = await Promise.all(others.map(b => sounds(b.id).catch(() => [])));
      songs = others.map((bird, j) => ({ bird, clip: pick(clips[j]) })).filter(o => o.clip).slice(0, 2);
      if (songs.length) { songs = shuffle([{ bird: target, clip }, ...songs]); break; }
      clip = null;
    }
    const playable = others && (game === 'photo' || clip);
    if (playable && game !== 'call') {
      const t = await taxon(target.id).catch(() => null);
      shot = pick((t?.photos || []).slice(0, 5)) || { url: target.photo, credit: target.credit };
    }
    if (!alive) return;
    if (!playable) {
      if (round) return finish();
      el.innerHTML = `${empty("Couldn't load enough birds right now — try again in a bit.")}<p class="quiz-row"><button class="btn ghost" data-intro>Back</button></p>`;
      return;
    }
    round++; answered = false; song = null;
    const choices = shuffle([target, ...others]);
    const stage = {
      call: [`<button class="listen" aria-label="Play the call">${icon('play')}</button>`, "Who's singing?", choices.map(choice).join('')],
      photo: ['', "Who's this?", choices.map(nameOnly).join('')],
      song: ['', 'Which call is this bird’s?', (songs || []).map((o, i) => `<button class="choice song" data-id="${o.bird.id}" aria-pressed="false"><span class="listen">${icon('play')}</span><b>Call ${i + 1}</b></button>`).join('')],
    }[game];
    const photo = game === 'call' ? '' : `<div class="mystery"><img src="${esc(shot.url)}" alt="Mystery bird"></div>`;
    el.innerHTML = `<div class="quiz">${top()}${photo}${stage[0]}
      <p class="hint">${stage[1]}</p>
      <div class="choices${game === 'song' ? ' songs' : ''}">${stage[2]}</div>
      <div class="quiz-row quiz-next">${game === 'song' ? '<button class="btn" data-lock disabled>That’s the one</button>' : ''}</div>
      <p class="credit">${game === 'song' ? '' : credit(game === 'call' ? clip : shot)}</p>
    </div>`;
    if (game === 'call') { audio.src = clip.url; audio.play().catch(() => {}); }
  }

  function playSong(b) {
    if (b === song) return audio.paused ? audio.play().catch(() => {}) : audio.pause();
    song = b;
    const { clip } = songs.find(o => o.bird.id == b.dataset.id);
    $$('.song', el).forEach(x => x.setAttribute('aria-pressed', x === b));
    $('.credit', el).innerHTML = credit(clip);
    const lock = $('[data-lock]', el);
    if (lock) lock.disabled = false;
    audio.src = clip.url;
    audio.play().catch(() => {});
  }

  function answer(c) {
    if (answered) return;
    answered = true;
    const right = $(`.choice[data-id="${target.id}"]`, el);
    $('.choices', el).classList.add('done');
    const frame = $('.mystery', el);   // photo games stamp the photo, not the button
    $$('.choice', el).forEach(b => {
      if (!b.matches('.song')) b.disabled = true;
      else $('b', b).textContent = songs.find(o => o.bird.id == b.dataset.id).bird.common;   // songs stay playable, now named
    });
    if (game === 'song') $('.hint', el).textContent = `It's the ${target.common}!`;
    if (c === right) {
      score++; streak++; lastPhoto = target.photo;
      c.classList.add('right');
      stamp(frame || c, 'Yes!', { rot: -10 }).classList.add('ok');
      confetti(14);
    } else {
      streak = 0;
      c.classList.add('wrong'); right.classList.add('right');
      stamp(frame || right, frame ? 'Not quite' : 'This one', { rot: 8 });
    }
    $('.progress i', el).style.width = `${round / ROUNDS * 100}%`;
    $('.quiz-next', el).innerHTML = `<button class="btn" data-next>${round < ROUNDS ? GAMES[game].next : 'See my score'}</button>`;
  }

  function finish() {
    audio.pause();
    const g = GAMES[game], total = round, isBest = score > store.get()[g.best];
    if (isBest) store.set({ [g.best]: score });
    const r = score / Math.max(total, 1);
    const [title, msg] = r === 1 && total === ROUNDS ? ['Golden Feather', 'Every single one. You’re a natural.']
      : r >= .7 ? g.good : g.low;
    el.innerHTML = `${head()}<div class="card quiz-end">
      <p class="sci">your score</p>
      <div class="score">${score}<small>/${total}</small></div>
      <h2>${title}</h2><p class="muted">${msg}</p>
      <div class="quiz-row"><button class="btn rust" data-again>Play again</button><button class="btn ghost" data-intro>Change mode</button></div>
    </div>`;
    if (isBest) stamp($('.quiz-end', el), 'New best!', { x: '78%', y: '18%', rot: 14 });
    sticker({ img: lastPhoto || target?.photo, kicker: isBest ? 'New best score!' : `${score} of ${total} right`, title });
  }

  el.onclick = e => {
    const t = e.target.closest('[data-game], [data-mode], [data-start], [data-again], [data-intro], [data-next], [data-lock], .quiz > .listen, .choice');
    if (!t) return;
    const d = t.dataset;
    if (d.game) { game = d.game; intro(); }
    else if (d.mode) { mode = d.mode; $$('[data-mode]', el).forEach(c => c.setAttribute('aria-pressed', c === t)); }
    else if ('start' in d || 'again' in d) {
      audio.src = SILENT; audio.play().catch(() => {});   // unlock audio inside the tap (iOS)
      start();
    }
    else if ('intro' in d) intro();
    else if ('next' in d) nextRound();
    else if ('lock' in d) answer(song);
    else if (t.matches('.song')) playSong(t);
    else if (t.matches('.listen')) audio.paused ? audio.play().catch(() => {}) : audio.pause();
    else answer(t);
  };

  intro();
  return () => { alive = false; audio.pause(); audio.removeAttribute('src'); };
}
