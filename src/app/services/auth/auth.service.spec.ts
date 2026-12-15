import { TestBed } from '@angular/core/testing';
import {
  HttpClientTestingModule,
  HttpTestingController
} from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { environment } from '../../../environments/environments';

function createTokenWithOffset(offsetMs: number): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64');
  const payload = Buffer.from(
    JSON.stringify({ exp: Math.floor((Date.now() + offsetMs) / 1000) })
  ).toString('base64');

  return `${header}.${payload}.signature`;
}

function createTokenWithPayload(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');

  return `${header}.${body}.signature`;
}

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;
  let navigateMock: jest.Mock;

  beforeEach(() => {
    navigateMock = jest.fn().mockResolvedValue(true);

    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: Router, useValue: { navigate: navigateMock } as Partial<Router> }]
    });

    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
    localStorage.clear();
  });

  it('loads a profile only for a tenant session and clears it on logout', () => {
    service.loadOwnProfile();
    httpMock.expectNone(`${environment.apiUrl}/me`);
    const token = createTokenWithPayload({ tenant_id: 'tenant-a', membership_id: 'member-a', tenant_role: 'Owner' });
    service.saveToken(token);
    service.loadOwnProfile();
    httpMock.expectOne(`${environment.apiUrl}/me`).flush({ photo: 'data:image/png;base64,AA==' });
    expect(service.profilePhoto()).toContain('data:image/png');
    service.logout();
    expect(service.profilePhoto()).toBe('');
  });

  it('does not apply stale profile responses after changing sessions', () => {
    service.saveToken(createTokenWithPayload({ tenant_id: 'a', membership_id: 'a', tenant_role: 'Member' }));
    service.profilePhoto.set('previous-user-photo');
    service.loadOwnProfile();
    const pending = httpMock.expectOne(`${environment.apiUrl}/me`);
    service.saveToken(createTokenWithPayload({ tenant_id: 'b', membership_id: 'b', tenant_role: 'Owner' }));
    pending.flush({ photo: 'private-photo' });
    expect(service.profilePhoto()).toBe('');
  });

  it('does not let an older profile request overwrite a saved photo', () => {
    service.saveToken(createTokenWithPayload({ tenant_id: 'a', membership_id: 'a', tenant_role: 'Member' }));
    service.loadOwnProfile();
    const previous = httpMock.expectOne(`${environment.apiUrl}/me`);
    service.saveOwnPhoto('image/png', 'AA==').subscribe(result => service.profilePhoto.set(result.photo));
    httpMock.expectOne(`${environment.apiUrl}/me/photo`).flush({ photo: 'new-photo' });
    previous.flush({ photo: 'old-photo' });
    expect(service.profilePhoto()).toBe('new-photo');
  });

  it('retains the current photo when the same token is saved again', () => {
    service.saveToken('same-token');
    service.profilePhoto.set('photo');
    service.saveToken('same-token');
    expect(service.profilePhoto()).toBe('photo');
  });

  it('clears the photo when profile loading fails for the current session', () => {
    service.saveToken(createTokenWithPayload({ tenant_id: 'a', membership_id: 'a', tenant_role: 'Member' }));
    service.profilePhoto.set('old-photo');
    service.loadOwnProfile();
    httpMock.expectOne(`${environment.apiUrl}/me`).flush({}, { status: 503, statusText: 'Unavailable' });
    expect(service.profilePhoto()).toBe('');
  });

  it('sends photo and password changes to the current user endpoints', () => {
    service.saveOwnPhoto('image/png', 'AA==').subscribe();
    const photo = httpMock.expectOne(`${environment.apiUrl}/me/photo`);
    expect(photo.request.method).toBe('PUT');
    expect(photo.request.body).toEqual({ contentType: 'image/png', base64: 'AA==' });
    photo.flush({ photo: '' });
    service.changeOwnPassword('old', 'new-password').subscribe();
    const password = httpMock.expectOne(`${environment.apiUrl}/me/password`);
    expect(password.request.body).toEqual({ currentPassword: 'old', newPassword: 'new-password' });
    password.flush({});
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    jest.clearAllMocks();
  });

  it('should perform login request', () => {
    const credentials = { email: 'user@example.com', password: 'secret' };

    service.login(credentials).subscribe();

    const req = httpMock.expectOne(`${environment.apiUrl}/login`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(credentials);
    req.flush({ token: 'any' });
  });

  it('should perform register request', () => {
    const payload = {
      fullName: 'User Name',
      email: 'user@example.com',
      password: 'secret',
      organization: { legalName: 'Clinica A' }
    };

    service.register(payload).subscribe();

    const req = httpMock.expectOne(`${environment.apiUrl}/register`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(payload);
    req.flush({ token: 'any' });
  });

  it('should perform create organization request', () => {
    const payload = { legalName: 'Clinica A', tradeName: 'Viver Bem' };
    service.createOrganization(payload).subscribe();
    const req = httpMock.expectOne(`${environment.apiUrl}/organization`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(payload);
    req.flush({ token: 'owner-token' });
  });

  it('should identify complete tenant context', () => {
    const token = createTokenWithPayload({
      tenant_id: 'tenant-a', membership_id: 'membership-a', tenant_role: 'Owner'
    });
    expect(service.hasTenantContext(token)).toBe(true);
    expect(service.hasTenantContext(createTokenWithPayload({ tenant_id: 'tenant-a' }))).toBe(false);
    expect(service.hasTenantContext(null)).toBe(false);
  });

  it('should perform first access check request', () => {
    const email = 'user@example.com';

    service.checkFirstAccess(email).subscribe();

    const req = httpMock.expectOne(`${environment.apiUrl}/first-access/check`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ email });
    req.flush({ exists: true, canSetPassword: true });
  });

  it('should perform first access set password request', () => {
    const payload = { email: 'user@example.com', password: 'secret' };

    service.setFirstAccessPassword(payload.email, payload.password).subscribe();

    const req = httpMock.expectOne(`${environment.apiUrl}/first-access/set-password`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(payload);
    req.flush({ ok: true });
  });

  it('should perform forgot password request', () => {
    const payload = { email: 'user@example.com', password: 'secret' };

    service.forgotPassword(payload.email, payload.password).subscribe();

    const req = httpMock.expectOne(`${environment.apiUrl}/forgot-password`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(payload);
    req.flush({ ok: true });
  });

  it('should save and retrieve token', () => {
    service.saveToken('abc');
    expect(service.getToken()).toBe('abc');
    expect(localStorage.getItem('jwtToken')).toBe('abc');
  });

  it('should remove token and navigate on logout', () => {
    service.saveToken('abc');

    service.logout();

    expect(service.getToken()).toBeNull();
    expect(navigateMock).toHaveBeenCalledWith(['/login']);
  });

  it('should return true when token is valid and not expired', () => {
    const token = createTokenWithOffset(60_000);
    service.saveToken(token);

    expect(service.isAuthenticated()).toBe(true);
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('should logout and return false when token is expired', () => {
    const token = createTokenWithOffset(-60_000);
    service.saveToken(token);

    expect(service.isAuthenticated()).toBe(false);
    expect(service.getToken()).toBeNull();
    expect(navigateMock).toHaveBeenCalledWith(['/login']);
  });

  it('should logout and return false when token is malformed', () => {
    service.saveToken('invalid-token-value');

    expect(service.isAuthenticated()).toBe(false);
    expect(service.getToken()).toBeNull();
    expect(navigateMock).toHaveBeenCalledWith(['/login']);
  });

  it('should logout and return false when token payload parsing throws', () => {
    service.saveToken('header.invalid-json.signature');

    expect(service.isAuthenticated()).toBe(false);
    expect(service.getToken()).toBeNull();
    expect(navigateMock).toHaveBeenCalledWith(['/login']);
  });

  it('should logout and return false when jwt payload reader throws unexpectedly', () => {
    service.saveToken(createTokenWithPayload({ exp: Math.floor((Date.now() + 60_000) / 1000) }));
    jest
      .spyOn(
        service as unknown as { readJwtPayload(token: string): Record<string, unknown> | null },
        'readJwtPayload'
      )
      .mockImplementation(() => {
        throw new Error('unexpected');
      });

    expect(service.isAuthenticated()).toBe(false);
    expect(service.getToken()).toBeNull();
    expect(navigateMock).toHaveBeenCalledWith(['/login']);
  });

  it('should logout and return false when token has no finite expiration', () => {
    service.saveToken(createTokenWithPayload({ email: 'user@example.com' }));

    expect(service.isAuthenticated()).toBe(false);
    expect(service.getToken()).toBeNull();
    expect(navigateMock).toHaveBeenCalledWith(['/login']);
  });

  it('should reflect login state based on token presence', () => {
    expect(service.isLoggedIn()).toBe(false);

    service.saveToken('abc');
    expect(service.isLoggedIn()).toBe(true);

    service.logout();
    expect(service.isLoggedIn()).toBe(false);
  });

  it('should resolve display name from jwt name claim', () => {
    service.saveToken(createTokenWithPayload({ name: '  Maria Silva  ' }));

    expect(service.getUserDisplayName()).toBe('Maria Silva');
    expect(service.getUserInitials()).toBe('MS');
  });

  it('should resolve display name and initials from jwt email claim', () => {
    service.saveToken(createTokenWithPayload({ email: ' ana.paula@example.com ' }));

    expect(service.getUserDisplayName()).toBe('ana.paula@example.com');
    expect(service.getUserInitials()).toBe('AP');
  });

  it('should resolve the access level from the jwt claims', () => {
    service.saveToken(createTokenWithPayload({ access_level: '  Administrador  ' }));
    expect(service.getUserAccessLevel()).toBe('Administrador');

    service.saveToken(createTokenWithPayload({ role: 'Gestor' }));
    expect(service.getUserAccessLevel()).toBe('Gestor');

    service.saveToken(createTokenWithPayload({
      'http://schemas.microsoft.com/ws/2008/06/identity/claims/role': 'Leitura'
    }));
    expect(service.getUserAccessLevel()).toBe('Leitura');
  });

  it('should not claim an administrator profile when the jwt has no access level', () => {
    service.saveToken(createTokenWithPayload({ name: 'Maria Silva' }));

    expect(service.getUserAccessLevel()).toBe('Perfil nao informado');
  });

  it('should resolve finance read and manage permissions from tenant and employee claims', () => {
    service.saveToken(createTokenWithPayload({ tenant_role: 'Owner' }));
    expect(service.getClaim('tenant_role')).toBe('Owner');
    expect(service.hasFinanceReadAccess()).toBe(true);
    expect(service.hasFinanceManageAccess()).toBe(true);

    service.saveToken(createTokenWithPayload({ job_role: 'Financeiro', access_level: 'Leitura' }));
    expect(service.hasFinanceReadAccess()).toBe(true);
    expect(service.hasFinanceManageAccess()).toBe(false);

    service.saveToken(createTokenWithPayload({ job_role: 'Financeiro', access_level: 'Operacional' }));
    expect(service.hasFinanceManageAccess()).toBe(true);

    service.saveToken(createTokenWithPayload({ job_role: 'Clinico', access_level: 'Operacional' }));
    expect(service.hasFinanceReadAccess()).toBe(false);
    expect(service.hasFinanceManageAccess()).toBe(false);
    expect(service.getClaim('missing')).toBe('');
  });

  it('should resolve display name from email when name claim is blank', () => {
    service.saveToken(createTokenWithPayload({ name: '   ', email: 'user@example.com' }));

    expect(service.getUserDisplayName()).toBe('user@example.com');
  });

  it('should fallback to default display name when email claim is blank', () => {
    service.saveToken(createTokenWithPayload({ email: '   ' }));

    expect(service.getUserDisplayName()).toBe('Usuario');
  });

  it('should fallback to default display name when token payload is missing user data', () => {
    service.saveToken(createTokenWithPayload({ role: 'admin' }));

    expect(service.getUserDisplayName()).toBe('Usuario');
    expect(service.getUserInitials()).toBe('US');
  });

  it('should fallback to default display data when token is missing or invalid', () => {
    expect(service.getUserDisplayName()).toBe('Usuario');
    expect(service.getUserInitials()).toBe('US');

    service.saveToken('invalid');
    expect(service.getUserDisplayName()).toBe('Usuario');
  });

  it('should build initials for empty and single-part values', () => {
    const buildInitials = (
      service as unknown as { buildInitials(value: string): string }
    ).buildInitials.bind(service);

    expect(buildInitials('')).toBe('U');
    expect(buildInitials('@example.com')).toBe('U');
    expect(buildInitials('li')).toBe('LI');
    expect(buildInitials('ana-maria')).toBe('AM');
  });
});
