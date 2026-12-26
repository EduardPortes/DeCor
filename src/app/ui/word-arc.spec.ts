import { TestBed } from '@angular/core/testing';
import { WordArc } from './word-arc';

describe('WordArc', () => {
  async function render(lit: boolean[], flat = false): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(WordArc);
    fixture.componentRef.setInput('lit', lit);
    fixture.componentRef.setInput('flat', flat);
    await fixture.whenStable();
    return fixture.nativeElement;
  }

  const ticks = (element: HTMLElement) => [...element.querySelectorAll('.tick')];
  const lit = (element: HTMLElement) =>
    ticks(element).map((tick) => tick.classList.contains('lit'));
  const line = (tick: Element) => tick.querySelector('.on')!;
  const at = (tick: Element, name: string) => Number(line(tick).getAttribute(name));
  const width = (element: HTMLElement) => at(ticks(element)[0], 'stroke-width');

  it('tem uma marca por palavra, apaga só as falsas e é decorativo', async () => {
    const words = [true, true, false, true, false];
    const element = await render(words);

    expect(lit(element)).toEqual(words);
    expect(element.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelector('svg')!.textContent!.trim()).toBe('');
  });

  it('vai da esquerda para a direita, de 158° a 22°, com raio externo de 190', async () => {
    const element = await render(Array(12).fill(true));
    const angle = (tick: Element) => (Math.atan2(-at(tick, 'y2'), at(tick, 'x2')) * 180) / Math.PI;

    expect(angle(ticks(element)[0])).toBeCloseTo(158);
    expect(angle(ticks(element)[11])).toBeCloseTo(22);
    const first = ticks(element)[0];
    expect(Math.hypot(at(first, 'x2'), at(first, 'y2')) + width(element) / 2).toBeCloseTo(190);
    expect(width(element)).toBe(5);
  });

  it('com uma palavra põe a marca no alto', async () => {
    const element = await render([false]);

    expect(ticks(element)).toHaveLength(1);
    expect(at(ticks(element)[0], 'x2')).toBeCloseTo(0);
    expect(width(element)).toBe(5);
  });

  it('poucas marcas ficam juntas no alto, com a do meio no centro', async () => {
    const element = await render([true, false, true]);
    const [first, middle, last] = ticks(element).map((tick) => at(tick, 'x2'));

    expect(middle).toBeCloseTo(0);
    expect(first).toBeCloseTo(-last);
    expect(last).toBeCloseTo(Math.cos((56 * Math.PI) / 180) * 187.5);
  });

  it('pode mostrar só o texto', async () => {
    const fixture = TestBed.createComponent(WordArc);
    fixture.componentRef.setInput('lit', [true]);
    fixture.componentRef.setInput('bare', true);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('svg')).toBeNull();
    expect(fixture.nativeElement.querySelector('.under')).not.toBeNull();
  });

  it('com 90 palavras afina as marcas para metade do espaço entre elas', async () => {
    const element = await render(Array(90).fill(true));
    const spacing = (156 * (136 / 89) * Math.PI) / 180;

    expect(ticks(element)).toHaveLength(90);
    expect(width(element)).toBeCloseTo(spacing / 2);
  });

  it('a marca apagada continua à vista até a acesa cobri-la', async () => {
    const element = await render([true]);
    const off = element.querySelector('.off')!;

    expect(getComputedStyle(off).opacity).not.toBe('0');
  });

  it('com o teclado aberto fica baixo, sem mudar as marcas', async () => {
    const element = await render([true, false, true], true);
    const [, , width, height] = element.querySelector('svg')!.getAttribute('viewBox')!.split(' ');

    expect(Number(height) / Number(width)).toBeLessThan(0.2);
    expect(lit(element)).toEqual([true, false, true]);
  });
});
