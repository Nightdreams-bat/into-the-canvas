import { openStatues } from './statue/gallery.js';
import './entrance.css';

// The public-domain Daderot portrait is shared with the statue hall.
// Trace the sky boundary in the original 500 x 667 coordinates, then
// normalize the path so the crop stays registered at any display size.
const outline = [
  [0,596],[32,585],[84,583],[104,543],[132,502],[147,470],[151,411],[146,377],[130,346],[123,342],[102,354],
  [117,369],[128,392],[147,392],[140,417],[107,435],[77,436],[61,451],[49,439],[42,427],[34,390],
  [39,359],[45,349],[62,334],[80,309],[89,295],[93,284],[90,274],[95,254],[105,235],[117,225],
  [133,222],[169,224],[181,189],[189,154],[185,123],[189,86],[194,81],[197,113],[217,112],[235,97],
  [228,80],[234,74],[291,65],[314,69],[322,76],[320,85],[313,105],[300,134],[299,142],[312,162],
  [310,166],[304,168],[305,178],[304,193],[302,203],[296,207],[279,213],[291,221],[291,234],
  [305,260],[320,282],[317,289],[338,322],[344,345],[341,359],[342,379],[360,380],[373,388],[395,391],
  [402,375],[429,359],[444,339],[448,320],[464,311],[475,290],[500,272],[500,667],[0,667],
];
export const bronze = `<img class="bronze" alt="" src="/leaders/washington/refs/reference-15826042.jpg"
  style="clip-path:polygon(${outline.map(([x,y]) => x/5 + '% ' + y/6.67 + '%').join(',')})">`;

const arrow = '<svg aria-hidden="true" viewBox="0 0 42 20" fill="none" stroke="currentColor"><path d="M1 10h39m-9-8 9 8-9 8"/></svg>';
const sun = `<svg aria-hidden="true" viewBox="-25 -25 50 50" fill="none" stroke="currentColor">
  ${Array.from({length:32},(_,i) => '<path transform="rotate(' + i*11.25 + ')" d="M0 10V' + (i%2 ? 18 : 23) + '"/>').join('')}
  <circle r="7"/><circle r="3" fill="currentColor"/></svg>`;

export function mountEntrance(beginPainting) {
  const app = document.getElementById('app');
  const hall = document.createElement('nav');
  hall.className = 'entrance';
  hall.setAttribute('aria-label', 'Choose an experience');
  hall.innerHTML = `
    <h1>Into the Canvas</h1>
    <a href="#painting" class="door oil">
      <img class="leutze" alt="" src="/paintings/11417-hd.jpg">
      <span class="door-title"><i>The</i>Painting</span>
      <img class="leutze foreground" alt="" src="/paintings/11417-hd.jpg">
      <span class="invitation"><small>I</small>Step inside the painting ${arrow}</span>
    </a>
    <a href="#statue" class="door metal" aria-label="The Statue, beta">
      <span class="beta">Beta</span>
      <span class="door-title"><i>The</i>Statue</span>
      ${bronze}
      <span class="invitation"><small>II</small>Bring a statue to life ${arrow}</span>
    </a>
    <span class="seal">${sun}</span>`;
  document.body.append(hall);
  // Keep the split even until the visitor moves decisively to one side.
  hall.onpointermove = event => {
    if (event.pointerType !== 'mouse') return;
    const x = event.clientX / innerWidth;
    hall.dataset.side = x < .44 ? 'oil' : x > .56 ? 'metal' : '';
  };
  hall.onpointerleave = () => { delete hall.dataset.side; };
  let statue, started = false;
  function route() {
    const painting = location.hash === '#painting';
    const monument = location.hash === '#statue';
    hall.hidden = painting || monument;
    delete hall.dataset.side;
    app.hidden = !painting;
    document.title = painting ? 'Into the Canvas · Washington Crossing the Delaware'
      : monument ? 'Into the Canvas · The Statue' : 'Into the Canvas';
    if (!monument && statue) {
      statue.close();
      statue = null;
    }
    if (monument && !statue) {
      statue = openStatues(bronze, () => {
        if (statue && !statue.open) {
          statue = null;
          if (location.hash === '#statue') location.hash = '';
        }
      });
    }
    if (painting && !started) {
      started = true;
      beginPainting();
    }
  }
  window.addEventListener('hashchange', route);
  route();
}
