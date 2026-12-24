import { TestBed } from '@angular/core/testing';
import { provideServiceWorker } from '@angular/service-worker';
import { App } from './app';
import { AppUpdates } from './app-updates';
import { TextRefresh } from './use-cases/text-refresh';

describe('App', () => {
  const run = vi.fn(async (_now: Date) => {});

  beforeEach(async () => {
    run.mockClear();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideServiceWorker('ngsw-worker.js', { enabled: false }),
        { provide: TextRefresh, useValue: { run } },
      ],
    }).compileComponents();
  });

  afterEach(() => Reflect.deleteProperty(document, 'visibilityState'));

  function becomes(state: DocumentVisibilityState): void {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
    document.dispatchEvent(new Event('visibilitychange'));
  }

  it('começa a cuidar das atualizações ao ser criado', () => {
    const start = vi.spyOn(TestBed.inject(AppUpdates), 'start');

    TestBed.createComponent(App);

    expect(start).toHaveBeenCalledTimes(1);
  });

  it('confere os textos uma vez, só depois de desenhar a primeira tela', async () => {
    const fixture = TestBed.createComponent(App);
    expect(run).not.toHaveBeenCalled();

    await fixture.whenStable();
    fixture.detectChanges();

    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][0]).toBeInstanceOf(Date);
  });

  it('confere de novo quando o app volta a aparecer', async () => {
    await TestBed.createComponent(App).whenStable();
    run.mockClear();

    becomes('hidden');
    expect(run).not.toHaveBeenCalled();

    becomes('visible');
    expect(run).toHaveBeenCalledTimes(1);
  });
});
