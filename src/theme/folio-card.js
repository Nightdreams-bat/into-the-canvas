/** createStoryCard({ label, who_or_what, story, order }) and
 * createDifferenceCard({ topic, painting_shows, history_says, sources, confidence })
 * return article elements. Each source has title, url and quote.
 */
import { element } from './dom.js';
import { doubleRule, dropCap, fleuron, toRoman } from './ornaments.js';

function bindPage(card) {
  const textBlock = element('div','folio-text-block');
  textBlock.append(...card.childNodes);
  card.append(textBlock);
  return card;
}

export function createStoryCard({label, who_or_what, story = '', order = 1}) {
  const card = element('article', 'folio-card');
  const text = element('p', 'folio-story');
  const prose = String(story).trim();
  const first = new Intl.Segmenter().segment(prose)[Symbol.iterator]().next().value?.segment;
  if (first) text.append(dropCap(first), prose.slice(first.length));
  card.append(element('p','folio-label', 'Folio ' + toRoman(order)),
    element('h2','',label), element('p','folio-deck',who_or_what), doubleRule(), text, fleuron());
  return bindPage(card);
}
export function createDifferenceCard({topic, painting_shows, history_says, sources = [], confidence}) {
  const card = element('article','folio-card');
  card.append(element('p','folio-label','¶  Comparative note'), element('h2','',topic), doubleRule());
  for (const [label, body] of [['The painting',painting_shows],['The record',history_says]]) {
    card.append(element('h3','folio-label',label), element('p','',body));
  }
  if (confidence) card.append(element('p','folio-smallcaps','Confidence · ' + confidence));
  if (sources.length) {
    const notes = element('aside','folio-notes');
    notes.setAttribute('aria-label','Sources');
    for (const {title,url,quote} of sources) {
      const link = element('a','',title);
      if (/^https?:\/\//i.test(url)) link.href = url;
      notes.append(link);
      if (quote) notes.append(element('blockquote','',quote));
    }
    card.append(notes);
  }
  return bindPage(card);
}
