import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environments';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  readonly profilePhoto = signal('');
  private profileVersion = 0;
  private tokenKey = 'jwtToken';
  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient, private router: Router) {}

  login(credentials: { email: string; password: string }): Observable<any> {
    return this.http.post(`${this.apiUrl}/login`, credentials);
  }

  register(data: {
    fullName?: string;
    email: string;
    password: string;
    organization: { legalName: string; tradeName?: string; document?: string };
  }): Observable<any> {
    return this.http.post(`${this.apiUrl}/register`, data);
  }

  createOrganization(data: { legalName: string; tradeName?: string; document?: string }): Observable<any> {
    return this.http.post(`${this.apiUrl}/organization`, data);
  }

  hasTenantContext(token = this.getToken()): boolean {
    if (!token) return false;
    const payload = this.readJwtPayload(token);
    return typeof payload?.['tenant_id'] === 'string'
      && typeof payload?.['membership_id'] === 'string'
      && typeof payload?.['tenant_role'] === 'string';
  }

  checkFirstAccess(email: string): Observable<{ exists: boolean; canSetPassword: boolean }> {
    return this.http.post<{ exists: boolean; canSetPassword: boolean }>(`${this.apiUrl}/first-access/check`, { email });
  }

  setFirstAccessPassword(email: string, password: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/first-access/set-password`, { email, password });
  }

  forgotPassword(email: string, password: string): Observable<any> {
    return this.http.post(`${this.apiUrl}/forgot-password`, { email, password });
  }

  logout(): void {
    this.profilePhoto.set('');
    localStorage.removeItem(this.tokenKey);
    this.router.navigate(['/login']);
  }

  loadOwnProfile(): void {
    if (!this.hasTenantContext()) return;
    const token = this.getToken();
    const version = this.profileVersion;
    this.http.get<{ photo: string }>(`${this.apiUrl}/me`).subscribe({
      next: result => { if (token === this.getToken() && version === this.profileVersion) this.profilePhoto.set(result.photo); },
      error: () => { if (token === this.getToken() && version === this.profileVersion) this.profilePhoto.set(''); }
    });
  }

  saveOwnPhoto(contentType: string, base64: string): Observable<{ photo: string }> {
    const token = this.getToken();
    return this.http.put<{ photo: string }>(`${this.apiUrl}/me/photo`, { contentType, base64 }).pipe(
      tap(() => { if (token === this.getToken()) this.profileVersion++; })
    );
  }

  changeOwnPassword(currentPassword: string, newPassword: string): Observable<unknown> {
    return this.http.put(`${this.apiUrl}/me/password`, { currentPassword, newPassword });
  }

  saveToken(token: string): void {
    if (token !== this.getToken()) this.profilePhoto.set('');
    localStorage.setItem(this.tokenKey, token);
  }

  getToken(): string | null {
    return localStorage.getItem(this.tokenKey);
  }

  private readJwtPayload(token: string): Record<string, unknown> | null {
    try {
      const [, payloadPart] = token.split('.');
      if (!payloadPart) {
        return null;
      }

      const normalized = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
      const payload = JSON.parse(atob(padded));
      return payload as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  private getJwtPayload(): Record<string, unknown> | null {
    const token = this.getToken();
    return token ? this.readJwtPayload(token) : null;
  }

  getUserDisplayName(): string {
    const payload = this.getJwtPayload();
    const rawName = (payload?.['name'] as string | undefined);

    if (typeof rawName === 'string' && rawName.trim()) {
      return rawName.trim();
    }

    const email = payload?.['email'];
    if (typeof email === 'string' && email.trim()) {
      return email.trim();
    }

    return 'Usuario';
  }

  getUserInitials(): string {
    return this.buildInitials(this.getUserDisplayName());
  }

  /** Returns the access level issued by the authentication API for the current session. */
  getUserAccessLevel(): string {
    const payload = this.getJwtPayload();
    const accessLevel = payload?.['access_level']
      ?? payload?.['role']
      ?? payload?.['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'];

    if (typeof accessLevel === 'string' && accessLevel.trim()) {
      return accessLevel.trim();
    }

    return 'Perfil nao informado';
  }

  /** Returns a normalized custom claim from the current access token. */
  getClaim(name: string): string {
    const value = this.getJwtPayload()?.[name];
    return typeof value === 'string' ? value.trim() : '';
  }

  /** Financial read access shared by navigation and route guards. */
  hasFinanceReadAccess(): boolean {
    const tenantRole = this.getClaim('tenant_role');
    const accessLevel = this.getClaim('access_level');
    const jobRole = this.getClaim('job_role');
    return this.isOneOf(tenantRole, 'Owner', 'Administrator', 'Proprietario', 'Administrador')
      || this.isOneOf(accessLevel, 'Administrador', 'Gestor')
      || this.isOneOf(jobRole, 'Financeiro');
  }

  /** Financial mutation access; a Financeiro/Leitura user remains read-only. */
  hasFinanceManageAccess(): boolean {
    const tenantRole = this.getClaim('tenant_role');
    const accessLevel = this.getClaim('access_level');
    const jobRole = this.getClaim('job_role');
    return this.isOneOf(tenantRole, 'Owner', 'Administrator', 'Proprietario', 'Administrador')
      || this.isOneOf(accessLevel, 'Administrador')
      || (this.isOneOf(jobRole, 'Financeiro') && this.isOneOf(accessLevel, 'Gestor', 'Operacional'));
  }

  isAuthenticated(): boolean {
    const token = this.getToken();
    if (!token) return false;

    try {
      const payload = this.readJwtPayload(token);
      const exp = Number(payload?.['exp']) * 1000;

      if (!Number.isFinite(exp) || Date.now() > exp) {
        this.logout();
        return false;
      }
      return true;
    } catch {
      this.logout();
      return false;
    }
  }

  isLoggedIn(): boolean {
    return !!this.getToken();
  }

  private buildInitials(value: string): string {
    const trimmed = value.trim();
    if (!trimmed) return 'U';

    const cleaned = trimmed.includes('@') ? trimmed.split('@')[0] : trimmed;
    const parts = cleaned.split(/[\s._-]+/).filter(Boolean);
    if (!parts.length) return 'U';

    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }

    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }

  private isOneOf(value: string, ...candidates: string[]): boolean {
    return candidates.some((candidate) => candidate.localeCompare(value, undefined, { sensitivity: 'accent' }) === 0);
  }
}
