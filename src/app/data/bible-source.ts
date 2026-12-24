import { VerseSource } from '../core/model';
import { Reference } from '../core/reference';

export interface Translation {
  id: string;
  name: string;
  abbreviation: string;
  copyright: string;
}

export interface Passage {
  text: string;
  copyright: string;
  source: VerseSource;
}

export type BibleErrorKind =
  | 'no-key'
  | 'invalid-key'
  | 'no-translation'
  | 'forbidden'
  | 'not-found'
  | 'limit'
  | 'offline'
  | 'failed';

const MESSAGES: Record<BibleErrorKind, string> = {
  'no-key': 'Conecte a API.Bible para buscar versículos.',
  'invalid-key': 'A API.Bible não aceitou a chave. Confira e cole de novo.',
  'no-translation': 'Escolha uma tradução no painel da API.Bible.',
  forbidden: 'Sua chave da API.Bible não dá acesso a este texto.',
  'not-found': 'A API.Bible não encontrou este texto nesta tradução.',
  limit: 'O limite mensal de consultas da API.Bible acabou.',
  offline: 'Sem internet. Tente de novo quando estiver conectado.',
  failed: 'Não foi possível consultar a API.Bible. Tente de novo.',
};

/** A mensagem pode ir direto para a tela. */
export class BibleError extends Error {
  constructor(readonly kind: BibleErrorKind) {
    super(MESSAGES[kind]);
    this.name = 'BibleError';
  }
}

/** Contrato dos textos bíblicos. Toda falha é um `BibleError`. */
export abstract class BibleSource {
  /** Só as em português. */
  abstract translations(): Promise<Translation[]>;
  /** O mesmo com uma chave ainda não salva, para testá-la: não a guarda nem usa o cache. */
  abstract checkKey(key: string): Promise<Translation[]>;
  /** Em ordem canônica. */
  abstract books(translationId: string): Promise<{ book: string; chapters: number[] }[]>;
  abstract verses(translationId: string, book: string, chapter: number): Promise<number[]>;
  /** `fresh` ignora o que está guardado e consulta a API. */
  abstract passage(
    translationId: string,
    ref: Reference,
    options?: { fresh?: boolean },
  ): Promise<Passage>;
  /** Apaga os textos guardados que venceram. Não usa a rede e nunca falha. */
  abstract purgeExpired(): Promise<void>;
  /** Avisa o FUMS que o texto foi exibido. Nunca falha. */
  abstract viewed(source: VerseSource): void;
}

/** A chave da API.Bible do usuário, guardada só no aparelho. */
export abstract class ApiKeyStore {
  abstract load(): Promise<string | null>;
  abstract save(key: string): Promise<void>;
  abstract clear(): Promise<void>;
}
