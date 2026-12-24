import { Component, ElementRef, output, viewChild } from '@angular/core';
import { lettersIn } from '../core/words';

/**
 * Campo invisível que abre o teclado do telefone e entrega uma letra por vez. Lê o que entrou no
 * campo, e não as teclas: o teclado do iPhone não diz quais são.
 */
@Component({
  selector: 'app-letter-input',
  template: `<input
    #field
    type="text"
    aria-label="Primeira letra da palavra"
    autocomplete="off"
    autocorrect="off"
    autocapitalize="off"
    spellcheck="false"
    enterkeyhint="done"
    (compositionstart)="composing = true"
    (compositionend)="endComposition()"
    (input)="read($event)"
    (keydown.enter)="enter($event)"
  />`,
  styles: `
    /* No alto da tela, para o iPhone não rolar a página até ele. */
    :host {
      position: absolute;
      top: 72px;
      right: 0;
      left: 0;
      height: 24px;
      overflow: hidden;
      opacity: 0;
      pointer-events: none;
    }
    /* Com menos de 16 px o iPhone aproxima a tela ao abrir o teclado. */
    input {
      width: 100%;
      height: 100%;
      padding: 0;
      border: 0;
      font-size: 1rem;
      caret-color: transparent;
    }
  `,
})
export class LetterInput {
  readonly letter = output<string>();
  readonly entered = output<void>();

  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  protected composing = false;
  /** Quantas letras do campo já foram entregues, enquanto uma composição não deixa limpá-lo. */
  private taken = 0;

  /** O iPhone só abre o teclado se isto rodar dentro do próprio toque. */
  focus(): void {
    this.field().nativeElement.focus({ preventScroll: true });
  }

  blur(): void {
    this.field().nativeElement.blur();
  }

  owns(target: EventTarget | null): boolean {
    return target === this.field().nativeElement;
  }

  /** De um trecho que chega de uma vez, por deslize ou sugestão, vale só a primeira letra. */
  protected read(event?: Event): void {
    const letters = lettersIn(this.field().nativeElement.value);
    const fresh = letters[this.taken];
    // Ao fim da composição o Safari apaga o trecho e o põe de novo: não são letras novas.
    const replacing = (event as InputEvent | undefined)?.inputType === 'deleteCompositionText';
    if (!replacing) this.taken = letters.length;
    if (!this.composing) this.clear();
    if (fresh) this.letter.emit(fresh);
  }

  protected endComposition(): void {
    this.composing = false;
    this.read();
  }

  protected enter(event: Event): void {
    const { isComposing, repeat } = event as KeyboardEvent;
    if (isComposing || repeat) return;
    event.preventDefault();
    this.entered.emit();
  }

  private clear(): void {
    this.taken = 0;
    this.field().nativeElement.value = '';
  }
}
