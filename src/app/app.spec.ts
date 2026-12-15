import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { AuthService } from './services/auth/auth.service';
import { App } from './app';
import { NotificationCenterService } from './services/notification-center/notification-center.service';

describe('App', () => {
  let routerEvents$: Subject<NavigationEnd>;
  let routerStub: { url: string; events: Subject<NavigationEnd> };

  beforeEach(async () => {
    routerEvents$ = new Subject<NavigationEnd>();
    routerStub = {
      url: '/dashboard',
      events: routerEvents$
    };

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideZonelessChangeDetection(),
        { provide: Router, useValue: routerStub },
        {
          provide: AuthService,
          useValue: {
            profilePhoto: signal(''),
            loadOwnProfile: jest.fn(),
            logout: jest.fn(),
            getUserDisplayName: jest.fn().mockReturnValue('Test User'),
            getUserInitials: jest.fn().mockReturnValue('TU'),
            getUserAccessLevel: jest.fn().mockReturnValue('Administrador'),
            hasFinanceReadAccess: jest.fn().mockReturnValue(true)
          }
        },
        { provide: NotificationCenterService, useValue: { items: signal([]), start: jest.fn() } }
      ]
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should keep the global toast viewport mounted for every route', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('vc-toast-container')).not.toBeNull();
  });

  it('should render wrapper shell for protected routes', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('vyracare-wrapper')).not.toBeNull();
  });

  it('should show router outlet only on auth routes', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    routerStub.url = '/login';
    routerEvents$.next(new NavigationEnd(1, '/login', '/login'));
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('vyracare-wrapper')).toBeNull();
    expect(compiled.querySelector('router-outlet')).not.toBeNull();
  });
});
