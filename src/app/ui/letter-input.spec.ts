import { TestBed } from '@angular/core/testing';
import { LetterInput } from './letter-input';

describe('LetterInput', () => {
  let field: HTMLInputElement;
  let letters: string[];
  let entered: number;

  beforeEach(async () => {
    const fixture = TestBed.createComponent(LetterInput);
    letters = [];
    entered = 0;
    fixture.componentInstance.letter.subscribe((letter) => letters.push(letter));
    fixture.componentInstance.entered.subscribe(() => entered++);
    await fixture.whenStable();
    field = fixture.nativeElement.querySelector('input');
  });

  const input = (value: string, inputType = 'insertText') => {
    field.value = value;
    field.dispatchEvent(new InputEvent('input', { inputType }));
  };
  const composition = (type: 'start' | 'end') =>
    field.dispatchEvent(new CompositionEvent(`composition${type}`));
  const enter = (init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, ...init });
    field.dispatchEvent(event);
    return event;
  };

  it('desliga as ajudas do teclado', () => {
    for (const name of ['autocomplete', 'autocorrect', 'autocapitalize']) {
      expect(field.getAttribute(name)).toBe('off');
    }
    expect(field.getAttribute('spellcheck')).toBe('false');
    expect(field.getAttribute('enterkeyhint')).toBe('done');
  });

  it('entrega cada letra e limpa o campo', () => {
    input('g');
    expect(field.value).toBe('');
    input('É');
    expect(letters).toEqual(['g', 'É']);
  });

  it('de um trecho por deslize ou sugestão, só a primeira letra', () => {
    input(' “guardo ', 'insertReplacementText');
    expect(letters).toEqual(['g']);
    expect(field.value).toBe('');
  });

  it('ignora espaço, sinais e o campo vazio do apagar', () => {
    input(' ');
    input(',');
    input('', 'deleteContentBackward');
    expect(letters).toEqual([]);
  });

  it('acento morto: ´ e depois e contam uma vez, sem mexer no campo no meio', () => {
    composition('start');
    input('ˆ', 'insertCompositionText');
    expect(letters).toEqual([]);
    expect(field.value).toBe('ˆ');
    input('ê', 'insertCompositionText');
    composition('end');
    expect(letters).toEqual(['ê']);
    expect(field.value).toBe('');
  });

  it('no Safari, o trecho reposto ao fim da composição não conta de novo', () => {
    composition('start');
    input('é', 'insertCompositionText');
    input('', 'deleteCompositionText');
    input('é', 'insertFromComposition');
    composition('end');
    expect(letters).toEqual(['é']);
  });

  it('quando a letra só chega depois do fim da composição, conta uma vez', () => {
    composition('start');
    input('´', 'insertCompositionText');
    input('', 'deleteCompositionText');
    composition('end');
    input('é');
    expect(letters).toEqual(['é']);
  });

  it('teclado que compõe a palavra inteira: cada letra conta ao entrar', () => {
    composition('start');
    input('g', 'insertCompositionText');
    input('gt', 'insertCompositionText');
    input('g', 'insertCompositionText'); // apagou
    input('gp', 'insertCompositionText');
    composition('end');
    expect(letters).toEqual(['g', 't', 'p']);
  });

  it('avisa o retorno, mas não o que confirma a composição nem o repetido', () => {
    expect(enter().defaultPrevented).toBe(true);
    enter({ isComposing: true });
    enter({ repeat: true });
    expect(entered).toBe(1);
  });
});
