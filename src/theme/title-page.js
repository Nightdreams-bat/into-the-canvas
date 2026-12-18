/** createTitlePage({ title, subtitle, credit, onEnter }) returns a section.
 * Place it over the painting or supply an image on its container. */
import { element } from './dom.js';
import { fleuron } from './ornaments.js';
export function createTitlePage({title, subtitle, credit, onEnter}) {
  const page = element('section','folio-title-page');
  const copy = element('div','folio-title-copy');
  const button = element('button','folio-gilded','Step inside');
  button.type = 'button';
  if (onEnter) button.addEventListener('click', onEnter);
  copy.append(fleuron(), element('h1','',title));
  if (subtitle) copy.append(element('p','folio-subtitle',subtitle));
  copy.append(button);
  page.append(copy);
  if (credit) page.append(element('p','folio-credit',credit));
  return page;
}
