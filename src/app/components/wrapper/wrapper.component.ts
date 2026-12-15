import { ChangeDetectionStrategy, Component, computed, DestroyRef, HostListener, inject, signal } from '@angular/core';

import { NavigationEnd, Router, RouterOutlet, type Route } from '@angular/router';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  VcNavbarComponent,
  VcIconComponent,
  VcSidebarComponent,
  type VcNavbarAction,
  type VcNotificationItem,
  type VcNavbarSearchSuggestion,
  type VcSidebarGroup,
  type VcSidebarItem,
  type VcSidebarSupport
} from '@vyracare/design-system';

import { AuthService } from '../../services/auth/auth.service';
import { MobileBottomNavigationComponent } from '../mobile-bottom-navigation/mobile-bottom-navigation.component';
import { NavigationSearchService } from '../../services/navigation-search/navigation-search.service';
import { NotificationCenterService } from '../../services/notification-center/notification-center.service';
import type { ShellNotification } from '../../models/shell-notification.model';

type ShellSidebarBlueprint = {
  label: string;
  items: Array<{
    path: string;
    label: string;
    icon: string;
    children?: Array<{ path: string; label: string; icon: string }>;
  }>;
};

const SHELL_SIDEBAR_BLUEPRINT: ShellSidebarBlueprint[] = [
  {
    label: 'Area Clinica',
    items: [
      { path: 'dashboard', label: 'Dashboard', icon: 'grid-1x2' },
      { path: 'dashboard/agenda', label: 'Atendimentos', icon: 'calendar-event' },
      { path: 'pacientes', label: 'Pacientes', icon: 'people' }
    ]
  },
  {
    label: 'Cadastros',
    items: [
      { path: 'cadastro/funcionarios', label: 'Funcionarios', icon: 'person-badge' },
      { path: 'cadastro/procedimentos', label: 'Procedimentos', icon: 'clipboard2-pulse' }
    ]
  },
  {
    label: 'Gestao',
    items: [
      {
        path: 'financeiro-menu', label: 'Financeiro', icon: 'cash-coin', children: [
          { path: 'financeiro', label: 'Visao geral', icon: 'grid-1x2' },
          { path: 'financeiro/recebimentos', label: 'Recebimentos', icon: 'cash-coin' },
          { path: 'financeiro/pagamentos', label: 'Pagamentos', icon: 'credit-card' },
          { path: 'financeiro/compras', label: 'Compras', icon: 'bag' },
          { path: 'financeiro/movimentacoes', label: 'Caixa', icon: 'arrow-left-right' }
        ]
      }
    ]
  }
];

@Component({
  selector: 'vyracare-wrapper',
  standalone: true,
  imports: [
    RouterOutlet,
    VcNavbarComponent,
    VcIconComponent,
    VcSidebarComponent,
    MobileBottomNavigationComponent
],
  templateUrl: './wrapper.component.html',
  styleUrls: ['./wrapper.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class WrapperComponent {
  private readonly authService = inject(AuthService);
  private readonly notificationCenter = inject(NotificationCenterService);
  /** Notifications displayed in the shell header. */
  protected readonly notifications = this.notificationCenter.items;
  /** Profile actions rendered in the shell dropdown. */
  protected readonly profileActions: VcNavbarAction[] = [{ id: 'profile', label: 'Meu perfil' }, { id: 'logout', label: 'Sair' }];
  protected readonly profilePhoto = this.authService.profilePhoto;
  /** Support card shown at the bottom of the sidebar. */
  protected readonly sidebarSupport: VcSidebarSupport = {
    title: 'Precisa de ajuda?',
    description: 'Nossa equipe esta pronta para apoiar sua operacao.',
    linkLabel: 'suporte@vyracare.com',
    linkHref: 'mailto:suporte@vyracare.com'
  };
  protected readonly userDisplayName: string;
  protected readonly userInitials: string;
  protected readonly userAccessLevel: string;
  protected readonly searchValue = signal('');
  protected readonly searchSuggestions = computed<VcNavbarSearchSuggestion[]>(() =>
    this.navigationSearch.search(this.searchValue(), 5).map(({ id, label, description, icon }) => ({
      id,
      label,
      description,
      icon
    }))
  );
  protected readonly currentUrl = signal('/');
  /** Controls the responsive navigation drawer without affecting the desktop sidebar. */
  protected readonly mobileMenuOpen = signal(false);
  protected readonly sidebarGroups: VcSidebarGroup[];
  protected readonly mobileNavigationItems: VcSidebarItem[] = [
    { id: 'dashboard', label: 'Início', icon: 'grid-1x2' },
    { id: 'dashboard/agenda', label: 'Agenda', icon: 'calendar-event' },
    { id: 'pacientes', label: 'Pacientes', icon: 'people' }
  ];

  constructor(
    private readonly router: Router,
    private readonly navigationSearch: NavigationSearchService,
    destroyRef: DestroyRef
  ) {
    this.userDisplayName = this.authService.getUserDisplayName();
    this.userInitials = this.authService.getUserInitials();
    this.userAccessLevel = this.authService.getUserAccessLevel();
    this.authService.loadOwnProfile();
    this.sidebarGroups = this.buildSidebarGroups(this.router.config);
    this.notificationCenter.start();
    this.syncCurrentUrl();

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(destroyRef)
      )
      .subscribe(() => this.syncCurrentUrl());
  }

  /** Active sidebar item derived from the current route tree. */
  protected get activeSidebarItemId(): string {
    const currentPath = this.currentUrl();
    const items = this.sidebarGroups.flatMap((group) => group.items.flatMap(item => [item, ...(item.children ?? [])]));
    const activeItem =
      items.find((item) => currentPath === item.id) ??
      items
        .filter((item) => currentPath.startsWith(`${item.id}/`))
        .sort((left, right) => right.id.length - left.id.length)[0];

    return activeItem?.id ?? '';
  }

  /** Highlights the mobile menu tab while a secondary registration route is active. */
  protected get mobileMenuContainsActiveRoute(): boolean {
    return this.activeSidebarItemId.startsWith('cadastro/');
  }

  /** Keeps the search field state in sync with the navbar output. */
  handleSearchChange(value: string): void {
    this.searchValue.set(value);
  }

  /** Confirms the search interaction and keeps the latest term visible. */
  handleSearchSubmit(value: string): void {
    const query = value.trim();
    this.searchValue.set(query);
    if (query) {
      void this.router.navigate(['/busca'], { queryParams: { q: query } });
    }
  }

  /** Routes directly to an autocomplete destination. */
  handleSearchSuggestion(suggestion: VcNavbarSearchSuggestion): void {
    const destination = this.navigationSearch.findById(suggestion.id);
    if (!destination) {
      return;
    }

    this.searchValue.set('');
    void this.router.navigateByUrl(destination.path);
  }

  /** Routes the user to the application root, which redirects to the dashboard. */
  navigateToRoot(): void {
    void this.router.navigateByUrl('/');
  }

  /** Routes the user according to the selected sidebar item. */
  selectSidebarItem(item: VcSidebarItem): void {
    this.closeMobileMenu();
    void this.router.navigateByUrl(`/${item.id}`);
  }

  /** Opens or closes the responsive navigation drawer. */
  toggleMobileMenu(): void {
    this.mobileMenuOpen.update((open) => !open);
  }

  /** Closes the responsive navigation drawer and restores the page context. */
  closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  /** Lets keyboard users dismiss the responsive drawer with Escape. */
  @HostListener('document:keydown.escape')
  handleEscape(): void {
    this.closeMobileMenu();
  }

  /** Executes shell profile actions. */
  handleProfileAction(action: VcNavbarAction): void {
    if (action.id === 'profile') void this.router.navigateByUrl('/meu-perfil');
    if (action.id === 'logout') {
      this.notificationCenter.stop();
      this.authService.logout();
    }
  }

  /** Marks a real API notification as read before opening its destination. */
  handleNotification(notification: VcNotificationItem): void {
    const selected = notification as ShellNotification;
    this.notificationCenter.markAsRead(selected).subscribe({
      next: () => void this.router.navigateByUrl(selected.route)
    });
  }

  /** Opens the complete list while preserving the current unread collection. */
  viewAllNotifications(): void {
    void this.router.navigateByUrl('/notificacoes');
  }

  /** Filters the configured routes to only expose screens that exist in the current shell. */
  private buildSidebarGroups(routes: Route[] = []): VcSidebarGroup[] {
    return SHELL_SIDEBAR_BLUEPRINT
      .map((group) => ({
        label: group.label,
        items: group.items
          .filter((item) => item.path !== 'financeiro-menu' || this.authService.hasFinanceReadAccess())
          .filter((item) => item.path === 'financeiro-menu' || routes.some((route) => route.path === item.path || route.path === item.path.split('/')[0]))
          .map((item) => ({
            id: item.path,
            label: item.label,
            icon: item.icon,
            children: item.children?.map(child => ({ id: child.path, label: child.label, icon: child.icon }))
          }))
      }))
      .filter((group) => group.items.length > 0);
  }

  /** Normalizes the current URL so sidebar matching stays stable. */
  private syncCurrentUrl(): void {
    this.currentUrl.set(this.router.url.split('?')[0].replace(/^\/+|\/+$/g, ''));
    this.closeMobileMenu();
  }
}
