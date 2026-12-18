import { element } from './theme/dom.js';
import { toRoman } from './theme/ornaments.js';

// Radii and detail coordinates are fractions of the original photograph.
// Lines without a history reference describe the matching scene hotspot.
export const chapters = {
  washington: {
    title: 'Washington',
    lines: [
      ['What’s wrong with this light?', 'night'],
      ['Gold light falls on his face.', 'night'],
      ['The army crossed in darkness.', 'night'],
    ],
    radius: [.076, .30],
    detail: [.416, .355, .056, .103],
    prompt: 'Follow his gaze. See how the brightest sky meets the edge of his profile.',
    letter: 'night',
  },
  bearer: {
    title: 'The other boat',
    titleSource: 'monroe',
    lines: [
      ['Who’s behind Washington?'],
      ['Tradition says James Monroe.'],
      ['Monroe crossed in another boat.', 'monroe'],
    ],
    radius: [.065, .134],
    detail: [.503, .393, .039, .071],
    prompt: 'Find the sliver of face between Washington’s shoulder and the flag.',
    letter: 'night',
  },
  flag: {
    title: 'A flag too soon?',
    titleSource: 'flag',
    lines: [
      ['A national flag? Not yet.', 'flag'],
      ['Congress adopted it nearly', 'flag'],
      ['six months after the crossing.', 'flag'],
    ],
    radius: [.114, .212],
    detail: [.609, .252, .063, .105],
    prompt: 'Pick out the stars in the folds of blue. Follow the staff down to the boat.',
    letter: 'weather',
  },
  rower: {
    title: 'One boot out',
    lines: [
      ['Could you hold this pose?'],
      ['One hand high above your head.'],
      ['One boot over broken ice.'],
    ],
    radius: [.105, .238],
    detail: [.166, .714, .062, .105],
    prompt: 'Look where the boot meets the ice. Imagine the boat shifting beneath you.',
    letter: 'weather',
  },
  ice: {
    title: 'The delay',
    lines: [
      ['What put the attack at risk?'],
      ['Ice held up the crossing.', 'night'],
      ['The last guns crossed at 3 a.m.', 'night'],
    ],
    radius: [.163, .114],
    detail: [.356, .814, .073, .08],
    prompt: 'Trace the jagged rim of light on the ice below Washington’s feet.',
    letter: 'artillery',
  },
  boats: {
    title: 'A floating army',
    lines: [
      ['How do you row a horse across?'],
      ['Ferries carried horses and guns.', 'boats'],
      ['Most troops took cargo boats.', 'boats'],
    ],
    radius: [.131, .175],
    detail: [.818, .453, .059, .102],
    prompt: 'Find the white horse behind the rowers. Follow the boats into the distance.',
    letter: 'artillery',
  },
  shore: {
    title: 'Land in sight',
    lines: [
      ['Can you see the far bank?'],
      ['A nor’easter hit the crossing.', 'weather'],
      ['Sleet made it hard to see.', 'weather'],
    ],
    radius: [.144, .106],
    detail: [.08, .407, .063, .06],
    prompt: 'Compare the tiny trees with the men in front. How wide does the river feel now?',
    letter: 'weather',
  },
  sky: {
    title: 'Borrowed dawn',
    lines: [
      ['What if you took the light away?'],
      ['The gold would leave the river.'],
      ['You’d have Christmas night.', 'night'],
    ],
    radius: [.168, .225],
    detail: [.273, .142, .065, .101],
    prompt: 'Find the single point of light above the clouds. Look for its glow in the water.',
    letter: 'night',
  },
};

function fact(tag, copy, spot, historyId) {
  const node = element(tag, '', copy);
  node.dataset.source = historyId ? '11417-history.json#' + historyId : '11417-scene.json#' + spot.id;
  return node;
}

// Shared by the painting tour and the battle and legacy chapters.
export function createReader(stage, labels, visit, onClose) {
  const chapter = element('section', 'chapter');
  chapter.hidden = true;
  const heading = element('div', 'chapter-heading');
  const prose = element('div', 'chapter-prose');
  prose.setAttribute('aria-live', 'polite');
  const nav = element('nav', 'chapters');
  nav.setAttribute('aria-label', 'Guided tour');
  const previous = element('button', '', '← Previous');
  const next = element('button', '', 'Next →');
  const steps = element('div', 'chapter-steps');
  const stop = element('button', 'whole', 'Whole painting ×');
  nav.append(previous, steps, next);
  chapter.append(heading, prose);
  stage.append(chapter, nav, stop);
  const buttons = labels.map((label, i) => {
    const button = element('button', '', toRoman(i + 1));
    button.setAttribute('aria-label', 'Chapter ' + toRoman(i + 1) + ', ' + label);
    button.onclick = () => visit(i);
    steps.append(button);
    return button;
  });

  stop.onclick = onClose;
  function show(i, title, source, left, action, advance) {
    stage.classList.add('in-story');
    chapter.hidden = false;
    chapter.classList.toggle('on-left', left);
    chapter.scrollTop = 0;
    const name = element('h2', '', title);
    name.dataset.source = source;
    heading.replaceChildren(element('div', 'chapter-label', 'Chapter ' + toRoman(i + 1)), name);
    buttons.forEach((button, n) => {
      button.setAttribute('aria-current', n === i ? 'step' : 'false');
    });
    steps.style.setProperty('--progress', (i + 1) / labels.length * 100 + '%');
    previous.disabled = !i;
    previous.onclick = () => visit(i - 1);
    next.textContent = action;
    next.onclick = advance;
    if (!nav.contains(document.activeElement) || document.activeElement.disabled) {
      buttons[i].focus({ preventScroll: true });
    }
  }

  return { chapter, prose, show, stop, next, previous };
}

export function createChapters({ stage, spots, diorama, differences, markers, onClose, lookAround }) {
  const { chapter, prose, show, next } = createReader(stage, spots.map(spot => spot.label), visit, onClose);
  let index = -1;
  let detail = false;
  const closer = element('button', 'closer');
  const wipe = element('input');
  wipe.type = 'range';
  wipe.value = 0;
  wipe.setAttribute('aria-label', 'Painting vs Record');
  const comparison = element('label', 'wipe');
  comparison.append(element('span', '', 'Painted dawn'), wipe, element('span', '', 'Stormy night'));
  chapter.append(closer, comparison);

  function renderText() {
    const spot = spots[index];
    const { lines, prompt, letter } = chapters[spot.id];
    const id = letter === 'artillery' ? 'night' : letter;
    const source = differences.find(diff => diff.id === id)?.sources.find(s =>
      s.kind === 'primary' && (letter === 'artillery') === s.title.startsWith('Washington'));
    if (wipe.valueAsNumber === 100 && source) {
      const link = fact('a', source.title, spot, id);
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      prose.replaceChildren(fact('blockquote', '“' + source.quote + '”', spot, id), link);
    } else if (detail) {
      prose.replaceChildren(fact('p', prompt, spot));
    } else {
      prose.replaceChildren(...lines.map(([text, ref]) => fact('p', text, spot, ref)));
    }
  }

  function illuminate() {
    const spot = spots[index];
    const story = chapters[spot.id];
    closer.textContent = detail ? 'Back to story' : 'Look closer';
    closer.setAttribute('aria-pressed', String(detail));
    wipe.value = 0;
    diorama.setWipe(0);
    diorama.focus(detail ? story.detail : [spot.x, spot.y, ...story.radius], detail);
    renderText();
  }

  function visit(i) {
    if (i < 0 || i >= spots.length) return onClose();
    index = i;
    const spot = spots[i];
    const story = chapters[spot.id];
    const last = i === spots.length - 1;
    const source = story.titleSource ? '11417-history.json#' + story.titleSource : '11417-scene.json#' + spot.id;
    show(i, story.title, source, spot.x >= .5, last ? 'Step into the boat →' : 'Next →',
      last ? lookAround : () => visit(i + 1));
    markers.setEnabled([]);
    detail = false;
    illuminate();
  }

  closer.onclick = () => { detail = !detail; illuminate(); };
  wipe.oninput = () => {
    diorama.setWipe(wipe.valueAsNumber / 100);
    if ((wipe.valueAsNumber === 100) !== Boolean(prose.querySelector('blockquote'))) renderText();
  };
  window.addEventListener('keydown', event => {
    if (index < 0 || stage.closest('[hidden]') || event.target === wipe || document.querySelector('dialog[open]')) return;
    if (event.key === 'ArrowRight') next.click();
    if (event.key === 'ArrowLeft' && index > 0) visit(index - 1);
  });
  return {
    visit,
    close() {
      if (index < 0) return;
      index = -1;
      stage.classList.remove('in-story');
      chapter.hidden = true;
      markers.setEnabled(null);
      diorama.setWipe(0);
      diorama.resetFocus();
    },
  };
}
