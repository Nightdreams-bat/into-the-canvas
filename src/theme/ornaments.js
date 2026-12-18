/** fleuron(), doubleRule(), dropCap(letter) return fresh DOM nodes. toRoman(n) returns I–MMMCMXCIX. */
export function fleuron() {
  const box = document.createElement('span');
  box.innerHTML = '<svg aria-hidden="true" focusable="false" class="folio-fleuron" viewBox="0 0 96 24" fill="none" stroke="currentColor"><path d="M1 15Q19 5 35 14T48 9Q48 3 43 2Q40 9 48 13Q56 9 53 2Q48 3 48 9Q44 21 61 14T95 15M22 11Q16 3 10 7Q13 13 22 11ZM74 11Q80 3 86 7Q83 13 74 11ZM32 13Q27 21 21 18Q24 12 32 13ZM64 13Q69 21 75 18Q72 12 64 13Z"/></svg>';
  return box.firstElementChild;
}
export function doubleRule() {
  const rule = document.createElement('hr');
  rule.className = 'folio-rule';
  return rule;
}
export function dropCap(letter) {
  const cap = document.createElement('span');
  cap.className = 'folio-initial';
  cap.append(fleuron(), String(letter));
  return cap;
}
export function toRoman(n) {
  if (!Number.isInteger(n) || n < 1 || n > 3999) throw new RangeError('Expected an integer between 1 and 3999');
  let roman = '';
  for (const [value, glyph] of [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']]) {
    while (n >= value) {
      roman += glyph;
      n -= value;
    }
  }
  return roman;
}
