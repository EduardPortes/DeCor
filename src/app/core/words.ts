export interface Word {
  lead: string; // pontuação antes
  core: string;
  trail: string; // pontuação depois
}

// lead, core (da primeira à última letra ou número, com seus acentos) e trail
const PARTS = /^(.*?)([\p{L}\p{N}](?:.*[\p{L}\p{N}])?\p{M}*)(.*)$/u;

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
 * por índice), depois entre as de 4 letras ou mais e só então entre as curtas.
 */
export function pickHidden(words: Word[], random: () => number, hard: number[] = []): boolean[] {
  const first: number[] = [];
  const long: number[] = [];
  const short: number[] = [];
  words.forEach((word, i) => {
    const group = hard.includes(i) ? first : countLetters(word.core) >= 4 ? long : short;
    group.push(i);
  });
  const order = [first, long, short].flatMap((group) => shuffle(group, random));
  const chosen = new Set(order.slice(0, Math.ceil(words.length / 2)));
  return words.map((_, i) => chosen.has(i));
}

export function firstLetter(word: Word): string {
  return /[\p{L}\p{N}]\p{M}*/u.exec(word.core)?.[0] ?? '';
}

function countLetters(core: string): number {
  return core.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
}

function shuffle(items: number[], random: () => number): number[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
