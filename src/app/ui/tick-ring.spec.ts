import { TestBed } from '@angular/core/testing';
import { TickRing } from './tick-ring';

describe('TickRing', () => {
  async function render(value: number): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(TickRing);
    fixture.componentRef.setInput('value', value);
    await fixture.whenStable();
    return fixture.nativeElement;
  }

  const ticks = (element: HTMLElement) => [...element.querySelectorAll('line')];
  const lit = (element: HTMLElement) =>
    ticks(element).map((tick) => tick.classList.contains('lit'));
  const at = (tick: Element, name: string) => Number(tick.getAttribute(name));

  it('tem 60 marcas e é decorativo', async () => {
    const element = await render(0.5);

    expect(ticks(element)).toHaveLength(60);
    expect(element.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('com 0,6 acende 36 marcas a partir do topo, em sentido horário', async () => {
    const element = await render(0.6);

    expect(lit(element)).toEqual([...Array(36).fill(true), ...Array(24).fill(false)]);
    const [top, right] = [ticks(element)[0], ticks(element)[15]];
    expect(at(top, 'x2')).toBeCloseTo(0);
    expect(at(top, 'y2')).toBeLessThan(0);
    expect(at(right, 'x2')).toBeGreaterThan(0);
    expect(at(right, 'y2')).toBeCloseTo(0);
  });

  it('a marca acesa vai até 157 e a apagada até 150, contando a ponta redonda', async () => {
    const element = await render(0.5);
    const reach = (tick: Element) =>
      Math.hypot(at(tick, 'x2'), at(tick, 'y2')) + at(tick, 'stroke-width') / 2;

    expect(reach(ticks(element)[0])).toBeCloseTo(157);
    expect(reach(ticks(element)[59])).toBeCloseTo(150);
  });

  it.each([
    [0, 0],
    [1, 60],
    [-1, 0],
    [2, 60],
    [NaN, 0],
  ])('com %s acende %s marcas', async (value, expected) => {
    const element = await render(value);

    expect(lit(element).filter(Boolean)).toHaveLength(expected);
  });
});
