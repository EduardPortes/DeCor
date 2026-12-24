export interface Word {
  lead: string; // pontuação antes
  core: string;
  trail: string; // pontuação depois
}

// Letra ou número. \p{Lm} são acentos soltos, como "ˆ", que não são letras de uma palavra.
const LETTER = '(?!\\p{Lm})[\\p{L}\\p{N}]';
// lead, core (da primeira à última letra ou número, com seus acentos) e trail
const PARTS = new RegExp(`^(.*?)(${LETTER}(?:.*${LETTER})?\\p{M}*)(.*)$`, 'u');

/** Sinais soltos ficam com a palavra anterior; antes da primeira, com o começo dela. */
export function splitWords(text: string): Word[] {
  const words: Word[] = [];
  let pending = '';
  for (const token of text.split(/\s+/).filter(Boolean)) {
    const parts = PARTS.exec(token);
    if (parts) {
      const [, lead, core, trail] = parts;
      words.push({ lead: pending + lead, core, trail });
      pending = '';
    } else if (words.length > 0) {
      words[words.length - 1].trail += ` ${token}`;
    } else {
      pending += `${token} `;
    }
  }
  return words;
}

/**
 * Marca metade das palavras, arredondada para cima. Sorteia primeiro entre as difíceis (`hard`,
 * por índice) e depois entre todas as outras.
 */
export function pickHidden(words: Word[], random: () => number, hard: number[] = []): boolean[] {
  const all = words.map((_, i) => i);
  const order = [
    ...shuffle(
      all.filter((i) => hard.includes(i)),
      random,
    ),
    ...shuffle(
      all.filter((i) => !hard.includes(i)),
      random,
    ),
  ];
  const chosen = new Set(order.slice(0, Math.ceil(words.length / 2)));
  return all.map((i) => chosen.has(i));
}

export function firstLetter(word: Word): string {
  return /[\p{L}\p{N}]\p{M}*/u.exec(word.core)?.[0] ?? '';
}

/** As letras e os números de um trecho, na ordem, sem acentos soltos nem pontuação. */
export function lettersIn(text: string): string[] {
  return text.match(new RegExp(LETTER, 'gu')) ?? [];
}

function shuffle(items: number[], random: () => number): number[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
