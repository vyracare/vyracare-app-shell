import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { VcAvatarComponent, VcButtonComponent, VcImagePickerComponent, VcInputComponent } from '@vyracare/design-system';
import { AuthService } from '../../services/auth/auth.service';

@Component({
  selector: 'vyracare-profile', standalone: true,
  imports: [FormsModule, VcAvatarComponent, VcButtonComponent, VcImagePickerComponent, VcInputComponent],
  templateUrl: './profile.component.html', styleUrls: ['./profile.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProfileComponent {
  protected readonly auth = inject(AuthService);
  protected selected: File | null = null;
  protected currentPassword = '';
  protected newPassword = '';
  protected confirmation = '';
  protected readonly photoMessage = signal('');
  protected readonly passwordMessage = signal('');
  protected readonly savingPhoto = signal(false);
  protected readonly savingPassword = signal(false);

  select(file: File | null): void { this.selected = file; this.photoMessage.set(''); }

  savePhoto(): void {
    const file = this.selected;
    if (!file || this.savingPhoto()) return;
    const token = this.auth.getToken();
    this.savingPhoto.set(true);
    const reader = new FileReader();
    reader.onerror = () => { this.savingPhoto.set(false); this.photoMessage.set('Não foi possível ler a imagem.'); };
    reader.onload = () => {
      if (token !== this.auth.getToken()) { this.savingPhoto.set(false); return; }
      const base64 = String(reader.result).split(',')[1];
      this.auth.saveOwnPhoto(file.type, base64).subscribe({
        next: result => {
          this.savingPhoto.set(false);
          if (token !== this.auth.getToken()) return;
          this.auth.profilePhoto.set(result.photo);
          if (this.selected === file) this.selected = null;
          this.photoMessage.set('Foto atualizada.');
        },
        error: () => { this.savingPhoto.set(false); this.photoMessage.set('Não foi possível salvar a imagem. Confira o arquivo e tente novamente.'); }
      });
    };
    reader.readAsDataURL(file);
  }

  changePassword(): void {
    if (this.savingPassword()) return;
    if (!this.currentPassword || this.newPassword.length < 6 || this.newPassword.length > 1024 || this.newPassword !== this.confirmation) {
      this.passwordMessage.set('Informe a senha atual e confirme uma nova senha de 6 a 1024 caracteres.'); return;
    }
    this.savingPassword.set(true);
    this.auth.changeOwnPassword(this.currentPassword, this.newPassword).subscribe({
      next: () => { this.currentPassword = ''; this.newPassword = ''; this.confirmation = ''; this.savingPassword.set(false); this.passwordMessage.set('Senha alterada.'); },
      error: () => { this.savingPassword.set(false); this.passwordMessage.set('Não foi possível alterar a senha. Verifique a senha atual e tente novamente.'); }
    });
  }
}
