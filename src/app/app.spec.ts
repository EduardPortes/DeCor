import { TestBed } from '@angular/core/testing';
import { provideServiceWorker } from '@angular/service-worker';
import { App } from './app';
import { AppUpdates } from './app-updates';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideServiceWorker('ngsw-worker.js', { enabled: false })],
    }).compileComponents();
  });

  it('começa a cuidar das atualizações ao ser criado', () => {
    const start = vi.spyOn(TestBed.inject(AppUpdates), 'start');

    TestBed.createComponent(App);

    expect(start).toHaveBeenCalledTimes(1);
  });
});
