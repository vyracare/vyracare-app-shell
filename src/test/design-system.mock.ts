import { Component, EventEmitter, forwardRef, Injectable, Input, Output, ChangeDetectionStrategy } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

@Component({
  selector: 'vc-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <button [type]="type" [disabled]="disabled || loading" (click)="clicked.emit($event)">
      <ng-content></ng-content>
    </button>
  `
})
export class VcButtonComponent {
  @Input() type: 'button' | 'submit' | 'reset' = 'button';
  @Input() variant = 'primary';
  @Input() loading = false;
  @Input() disabled = false;
  @Input() full = false;
  @Output() clicked = new EventEmitter<Event>();
}

@Component({
  selector: 'vc-input',
  standalone: true,
  template: `
    <label [attr.for]="id">{{ label }}</label>
    <input
      [id]="id"
      [type]="type"
      [placeholder]="placeholder"
      [disabled]="disabled"
      [value]="value"
      (input)="handleInput($event)"
      (blur)="onTouched()"
    />
    @if (error) {
      <small>{{ error }}</small>
    }
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => VcInputComponent),
      multi: true
    }
  ]
})
export class VcInputComponent implements ControlValueAccessor {
  @Input() id = '';
  @Input() label = '';
  @Input() placeholder = '';
  @Input() autocomplete = '';
  @Input() required = false;
  @Input() type = 'text';
  @Input() mask = '';
  @Input() error = '';
  value = '';
  disabled = false;
  onChange: (value: string) => void = () => undefined;
  onTouched: () => void = () => undefined;

  writeValue(value: string | null): void {
    this.value = value ?? '';
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled = isDisabled;
  }

  handleInput(event: Event): void {
    this.value = (event.target as HTMLInputElement).value;
    this.onChange(this.value);
  }
}

@Component({
  selector: 'vc-heading',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  template: '<h1><ng-content></ng-content></h1>'
})
export class VcHeadingComponent {
  @Input() level = 1;
}

@Component({
  selector: 'vc-text',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  template: '<p><ng-content></ng-content></p>'
})
export class VcTextComponent {
  @Input() muted = false;
  @Input() size = 'md';
}

@Component({
  selector: 'vc-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  template: '<span [attr.aria-label]="ariaLabel || null"></span>'
})
export class VcIconComponent {
  @Input() name = '';
  @Input() size: string | number = 'md';
  @Input() ariaLabel = '';
  @Input() decorative = true;
}

@Component({
  selector: 'vc-navbar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  template: ''
})
export class VcNavbarComponent {
  @Input() brandLabel = '';
  @Input() brandAccent = '';
  @Input() brandSubtitle = '';
  @Input() logoClickable = false;
  @Input() searchPlaceholder = '';
  @Input() searchValue = '';
  @Input() searchSuggestions: Array<{ id: string; label: string; description?: string; icon?: string }> = [];
  @Input() notifications: unknown[] = [];
  @Input() profileName = '';
  @Input() profileRole = '';
  @Input() profileInitials = '';
  @Input() profileImageUrl = '';
  @Input() profileActions: unknown[] = [];
  @Output() searchChange = new EventEmitter<string>();
  @Output() searchSubmitted = new EventEmitter<string>();
  @Output() searchSuggestionSelected = new EventEmitter<{ id: string; label: string; description?: string; icon?: string }>();
  @Output() logoClicked = new EventEmitter<void>();
  @Output() profileActionSelected = new EventEmitter<unknown>();
}

@Component({ selector: 'vc-avatar', standalone: true, template: '' })
export class VcAvatarComponent {
  @Input() imageUrl = '';
  @Input() initials = '';
}

@Component({ selector: 'vc-image-picker', standalone: true, template: '' })
export class VcImagePickerComponent {
  @Input() inputId = '';
  @Input() label = '';
  @Input() previewLabel = '';
  @Input() imageUrl = '';
  @Input() initials = '';
  @Output() selected = new EventEmitter<File | null>();
}

@Component({
  selector: 'vc-sidebar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  template: ''
})
export class VcSidebarComponent {
  @Input() groups: unknown[] = [];
  @Input() activeItemId = '';
  @Input() support: unknown = null;
  @Output() itemSelected = new EventEmitter<unknown>();
}

@Component({
  selector: 'vc-toast-container',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.Eager,
  template: '<div data-testid="toast-container"></div>'
})
export class VcToastContainerComponent {}

@Injectable({ providedIn: 'root' })
export class VcToastService {
  success(_title: string, _message?: string): string { return 'toast-success'; }
  error(_title: string, _message?: string): string { return 'toast-error'; }
  warning(_title: string, _message?: string): string { return 'toast-warning'; }
  info(_title: string, _message?: string): string { return 'toast-info'; }
}
