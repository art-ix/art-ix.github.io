// English lives in index.html; these are the strings scripts need plus Polish.
const EN = {
  say_flat: 'Pick an answer.', sound_on: 'Sound on', sound_off: 'Sound off',
  no: (g, a, b) => `Not ${g}. Start from ${a} × ${b - 1} = ${a * (b - 1)} and add ${a}.`,
  yes: (a, b) => `Yes! Count them if you like: ${a * b} cubes in that tower.`,
  streak: (n) => `Yes! ${n} right in a row, first try.`,
  cards: { laser: ['Laser', 'The paddle fires two beams'], multiball: ['Multiball', 'Three balls at once'], fireball: ['Fireball', 'Breaks splash to neighbors'], wide: ['Wide Paddle', 'A longer paddle'] },
  peek: (a, b) => `This tower is ${a} × ${b}. How many cubes?`,
};
const PL = {
  say_flat: 'Wybierz odpowiedź.', sound_on: 'Dźwięk wł.', sound_off: 'Dźwięk wył.',
  no: (g, a, b) => `Nie ${g}. Zacznij od ${a} × ${b - 1} = ${a * (b - 1)} i dodaj ${a}.`,
  yes: (a, b) => `Tak! Możesz policzyć: ta wieża ma ${a * b} kostek.`,
  streak: (n) => `Tak! Seria bez pomyłki: ${n}.`,
  cards: { laser: ['Laser', 'Paletka strzela dwoma promieniami'], multiball: ['Multiball', 'Trzy piłki naraz'], fireball: ['Fireball', 'Wybuch zabiera też sąsiednie cegły'], wide: ['Wide Paddle', 'Dłuższa paletka'] },
  peek: (a, b) => `Ta wieża to ${a} × ${b}. Ile ma kostek?`,
  title: 'blastwaver – Brick Rogue i Tabliczka mnożenia na Androida',
  picks: 'Gry', mt: 'Tabliczka mnożenia', get: 'Pobierz z Google Play', on_play: 'w Google Play',
  lead: 'Dwie gry na Androida: rozbijanie cegieł, w którym każda partia jest inna, i lis, który uczy tabliczki mnożenia.',
  hint: 'Stuknij, żeby wywołać falę uderzeniową. Przytrzymaj, żeby ją naładować.',
  br_text: 'Rozbijanie cegieł z domieszką roguelite. Ukończ poziom, wybierz ulepszenie i zbuduj swoją partię z laserów, wielu piłek i błyskawic.',
  wall_label: 'Grywalne demo. Paletką sterują strzałki w lewo i w prawo.',
  steer: 'Rusz w bok, żeby przejąć paletkę',
  br_f1: 'karty ulepszeń', br_f2: 'fuzji dwóch kart', br_f3: 'aren, od Orbit po Abyss', br_f4: 'poziomów między bossami',
  br_s1: 'Podtrzymuj combo', br_s2: 'Wybierz ulepszenie', br_s3: 'Błyskawica skacze po cegłach', br_s4: 'Volt strzela pięcioma laserami', br_s5: 'Trzy piłki, jedna paletka', br_s6: 'Rozbij rdzeń bossa',
  br_note: 'Działa offline i wystarcza jedna ręka. Reklamy są opcjonalne: możesz obejrzeć jedną za drugie życie lub nowe karty albo usunąć je jednorazowym zakupem.',
  mt_text: 'Przyjazny lis uczy dzieci w wieku 7–10 lat mnożenia i dzielenia do 100. Tutaj każdy wynik to wieża z dokładnie tylu kostek.',
  say_start: 'Wybierz odpowiedź albo stuknij dowolną wieżę.',
  mt_f1: 'minut dziennie', mt_f2: 'światów w Przygodzie', mt_f3: 'gry do ćwiczeń', mt_f4: 'języków',
  mt_s1: 'Lekcja na dziś', mt_s2: 'Wpisz wynik', mt_s3: 'Balony', mt_s4: 'Podróż w kosmos', mt_s5: 'Przygoda', mt_s6: 'Mapa wiedzy dla rodziców',
  mt_note: 'Działa offline i bez zakładania konta. Rodzeństwo ma osobne profile. Aplikacja jest darmowa i ma reklamy, które usuwa jednorazowy zakup.',
  end_title: 'Od początku to było 3025 kostek',
  end_text: 'Cała tabliczka od 1 × 1 do 10 × 10 daje w sumie 3025, czyli 55 × 55. Połóż sto wież na płasko, a wypełnią idealny kwadrat. Z tych samych kostek powstało logo oraz 63 cegły i piłka.',
  pp_br: 'Polityka prywatności Brick Rogue', pp_mt: 'Polityka prywatności Tabliczki mnożenia', all: 'blastwaver w Google Play',
};

export const tr = { ...EN };
export let lang = 'en';
const saved = () => { try { return localStorage.getItem('lang'); } catch { return null; } };

export function init_lang(on_change) {
  const els = [...document.querySelectorAll('[data-t]')], labelled = [...document.querySelectorAll('[data-t-label]')];
  const html = { title: document.title };
  els.forEach((e) => { html[e.dataset.t] ??= e.textContent; });
  labelled.forEach((e) => { html[e.dataset.tLabel] = e.getAttribute('aria-label'); });
  const btn = document.getElementById('lang');
  function set(l) {
    lang = l;
    Object.assign(tr, html, EN, l === 'pl' ? PL : {});
    document.documentElement.lang = l; document.title = tr.title;
    els.forEach((e) => { e.textContent = tr[e.dataset.t]; });
    labelled.forEach((e) => e.setAttribute('aria-label', tr[e.dataset.tLabel]));
    document.querySelectorAll('img[data-pl]').forEach((i) => { i.src = i.getAttribute('src').replace(/(-pl)?\.webp$/, l === 'pl' ? '-pl.webp' : '.webp'); });
    btn.textContent = l === 'pl' ? 'EN' : 'PL'; btn.lang = l === 'pl' ? 'en' : 'pl';
    btn.setAttribute('aria-label', l === 'pl' ? 'Switch to English' : 'Zmień język na polski');
    on_change();
  }
  btn.addEventListener('click', () => { const l = lang === 'pl' ? 'en' : 'pl'; try { localStorage.setItem('lang', l); } catch { /* private mode */ } set(l); });
  set(saved() || (navigator.language || 'en').toLowerCase().startsWith('pl') && 'pl' || 'en');
}
