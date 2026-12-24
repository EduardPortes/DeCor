import { BibleError, BibleErrorKind } from './bible-source';

describe('BibleError', () => {
  it('leva o tipo e uma mensagem em português', () => {
    const messages: Record<BibleErrorKind, string> = {
      'no-key': 'Conecte a API.Bible para buscar versículos.',
      'invalid-key': 'A API.Bible não aceitou a chave. Confira e cole de novo.',
      'no-translation': 'Escolha uma tradução no painel da API.Bible.',
      forbidden: 'Sua chave da API.Bible não dá acesso a este texto.',
      'not-found': 'A API.Bible não encontrou este texto nesta tradução.',
      limit: 'O limite mensal de consultas da API.Bible acabou.',
      offline: 'Sem internet. Tente de novo quando estiver conectado.',
      failed: 'Não foi possível consultar a API.Bible. Tente de novo.',
    };

    for (const [kind, message] of Object.entries(messages)) {
      const error = new BibleError(kind as BibleErrorKind);
      expect(error).toBeInstanceOf(Error);
      expect(error.kind).toBe(kind);
      expect(error.message).toBe(message);
    }
  });
});
