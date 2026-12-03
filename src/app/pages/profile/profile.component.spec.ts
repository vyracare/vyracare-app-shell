import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { AuthService } from '../../services/auth/auth.service';
import { ProfileComponent } from './profile.component';

describe('ProfileComponent', () => {
  const auth = {
    profilePhoto: signal(''), getUserInitials: () => 'AB', getToken: jest.fn(() => 'token'),
    saveOwnPhoto: jest.fn(), changeOwnPassword: jest.fn()
  };
  beforeEach(async () => {
    jest.clearAllMocks();
    auth.profilePhoto.set('');
    await TestBed.configureTestingModule({ imports: [ProfileComponent], providers: [provideZonelessChangeDetection(), { provide: AuthService, useValue: auth }] }).compileComponents();
  });

  it('associates each password label with a unique native field', () => {
    const fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    for (const id of ['current-password', 'new-password', 'confirm-password']) {
      expect(fixture.nativeElement.querySelectorAll(`#${id}`).length).toBe(1);
      expect(fixture.nativeElement.querySelector(`label[for="${id}"]`)).not.toBeNull();
    }
  });

  it('validates confirmation before sending a password and clears fields on success', () => {
    const fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance as any;
    component.currentPassword = 'old'; component.newPassword = 'new-pass'; component.confirmation = 'wrong';
    component.changePassword();
    expect(auth.changeOwnPassword).not.toHaveBeenCalled();
    component.confirmation = 'new-pass';
    auth.changeOwnPassword.mockReturnValue(of({}));
    component.changePassword();
    expect(auth.changeOwnPassword).toHaveBeenCalledWith('old', 'new-pass');
    expect(component.currentPassword).toBe('');
    expect(component.passwordMessage()).toContain('alterada');
  });

  it('reports password failure without clearing the input', () => {
    const fixture = TestBed.createComponent(ProfileComponent);
    const component = fixture.componentInstance as any;
    component.currentPassword = 'old'; component.newPassword = 'new-pass'; component.confirmation = 'new-pass';
    auth.changeOwnPassword.mockReturnValue(throwError(() => new Error('wrong password')));
    component.changePassword();
    expect(component.currentPassword).toBe('old');
    expect(component.passwordMessage()).toContain('senha atual');
  });

  it('saves a selected photo and updates the avatar', async () => {
    const fixture = TestBed.createComponent(ProfileComponent);
    const component = fixture.componentInstance as any;
    auth.saveOwnPhoto.mockReturnValue(of({ photo: 'data:image/png;base64,YWJj' }));
    component.select(new File(['abc'], 'photo.png', { type: 'image/png' }));
    component.savePhoto();
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(auth.saveOwnPhoto).toHaveBeenCalledWith('image/png', 'YWJj');
    expect(auth.profilePhoto()).toBe('data:image/png;base64,YWJj');
  });

  it('reports a failed photo upload without replacing the current avatar', async () => {
    const fixture = TestBed.createComponent(ProfileComponent);
    const component = fixture.componentInstance as any;
    auth.profilePhoto.set('existing-photo');
    auth.saveOwnPhoto.mockReturnValue(throwError(() => new Error('unavailable')));
    component.select(new File(['abc'], 'photo.png', { type: 'image/png' }));
    component.savePhoto();
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(auth.profilePhoto()).toBe('existing-photo');
    expect(component.photoMessage()).toContain('Não foi possível');
  });

  it('does not save a photo when no file is selected', () => {
    const component = TestBed.createComponent(ProfileComponent).componentInstance as any;
    component.savePhoto();
    expect(auth.saveOwnPhoto).not.toHaveBeenCalled();
  });

  it('keeps a newer selection when an earlier upload completes', async () => {
    const component = TestBed.createComponent(ProfileComponent).componentInstance as any;
    const response = new Subject<{ photo: string }>();
    auth.saveOwnPhoto.mockReturnValue(response);
    component.select(new File(['one'], 'one.png', { type: 'image/png' }));
    component.savePhoto();
    await new Promise(resolve => setTimeout(resolve, 30));
    const next = new File(['two'], 'two.png', { type: 'image/png' });
    component.select(next);
    response.next({ photo: 'saved-photo' });
    expect(component.selected).toBe(next);
  });
});
