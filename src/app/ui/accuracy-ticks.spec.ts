import { TestBed } from '@angular/core/testing';
import { AccuracyTicks } from './accuracy-ticks';

describe('AccuracyTicks', () => {
  async function render(values: number[]) {
    const fixture = TestBed.createComponent(AccuracyTicks);
    fixture.componentRef.setInput('values', values);
    await fixture.whenStable();
    const svg = (fixture.nativeElement as HTMLElement).querySelector('svg')!;
    const lines = [...svg.querySelectorAll<SVGLineElement>('.on')];
    const tracks = [...svg.querySelectorAll('.off')];
    const at = (line: Element, name: string) => Number(line.getAttribute(name));
    // As pontas redondas somam meia espessura em cada lado.
    const heightOf = (l: Element) => at(l, 'y1') - at(l, 'y2') + at(l, 'stroke-width');
    return {
      label: svg.getAttribute('aria-label'),
      role: svg.getAttribute('role'),
      width: Number(svg.getAttribute('width')),
      box: svg.getAttribute('viewBox')!.split(' ').map(Number),
      lines,
      heights: lines.map(heightOf),
      tracks: tracks.map((l) => ({ x: at(l, 'x1'), height: heightOf(l) })),
      xs: lines.map((l) => at(l, 'x1')),
      vertical: lines.every((l) => at(l, 'x1') === at(l, 'x2')),
    };
  }

  it('uma marca vertical por tentativa, com a altura da precisão', async () => {
    const { lines, heights, vertical, box } = await render([0.5, 1]);

    expect(lines).toHaveLength(2);
    expect(vertical).toBe(true);
    expect(heights[1]).toBeCloseTo(box[3]);
    expect(heights[0]).toBeCloseTo(box[3] / 2);
  });

  it('atrás de cada uma, uma marca apagada da altura de 100%, como referência', async () => {
    const { tracks, xs, box } = await render([0.1, 1]);

    expect(tracks).toEqual(xs.map((x) => ({ x, height: box[3] })));
  });

  it('uma precisão muito baixa ainda mostra uma marca curta', async () => {
    const { heights } = await render([0, 0.01, 0.5]);

    expect(heights[0]).toBeGreaterThanOrEqual(8);
    expect(heights[1]).toBe(heights[0]);
    expect(heights[2]).toBeGreaterThan(heights[0]);
  });

  it('as mais antigas são mais apagadas e só a última é a de destaque', async () => {
    const { lines } = await render([0.5, 0.6, 0.7]);

    const opacity = lines.map((line) => Number(line.style.opacity || 1));
    expect(opacity[0]).toBeLessThan(opacity[1]);
    expect(opacity[1]).toBeLessThan(opacity[2]);
    expect(opacity[2]).toBe(1);
    expect(lines.map((line) => line.classList.contains('last'))).toEqual([false, false, true]);
  });

  it('mostra as 30 mais recentes, que cabem em 375 px, e poucas não se espalham', async () => {
    const many = await render([0, ...Array(29).fill(0.5), 1]);
    expect(many.lines).toHaveLength(30);
    expect(many.heights[0]).toBeCloseTo(many.box[3] / 2);
    expect(many.width).toBeLessThanOrEqual(335);

    const few = await render([0.5, 1]);
    expect(few.xs[1] - few.xs[0]).toBe(many.xs[1] - many.xs[0]);
  });

  it('tem um resumo em texto para o leitor de tela', async () => {
    const { role, label } = await render([0.6, 0.4, 0.95]);
    expect(role).toBe('img');
    expect(label).toBe(
      'Gráfico de 3 tentativas, sem as de Escrever: precisão de 40% a 95%, a última com 95%',
    );
    expect((await render([0.6])).label).toBe(
      'Gráfico de 1 tentativa, sem as de Escrever: precisão de 60%',
    );
    expect((await render(Array(31).fill(1))).label).toBe(
      'Gráfico das 30 últimas tentativas, sem as de Escrever: precisão de 100% em todas',
    );
  });
});
