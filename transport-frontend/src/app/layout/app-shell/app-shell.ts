import { PermissionStore } from '../../shared/permissions/permission-store.service';
import { FeatureService } from '../../services/feature.service';
import { Component, signal, computed, inject, HostListener, ViewChild, ElementRef, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, NavigationEnd, RouterModule } from '@angular/router';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { ConfirmationDialogComponent } from '../../shared/confirmation-dialog/confirmation-dialog';
import { Subject, forkJoin, of } from 'rxjs';
import { debounceTime, distinctUntilChanged, filter, switchMap, catchError, takeUntil } from 'rxjs/operators';
import { FfThemeService } from '../../shared-ui/infrastructure/services/ff-theme.service';
import { AuthService } from '../../services/auth.service';
import { LogoPreviewService } from '../../shared/logo-upload/logo-preview';
import { MasterService } from '../../services/master.service';
import { BookingMgmtService } from '../../services/booking-mgmt.service';
import { TripMgmtService } from '../../services/trip-mgmt.service';
import { resolveTenantCompanyId } from '../../shared/tenant-context';

interface MenuItem {
  label: string;
  route: string;
  /** Optional query parameters (e.g. Driver App tab). */
  queryParams?: Record<string, string>;
  icon: string;
  badge?: string;
}

interface MenuGroup {
  groupName: string;
  items: MenuItem[];
}

interface SearchHit {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  icon: string;
  route: string;
}

import { FfToastComponent } from '@ff/ui';

import { ReportIssueDialogComponent } from '../../shared/support/report-issue-dialog';
import { SupportContextService, SupportService } from '../../services/support.service';
@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [CommonModule, RouterModule, MatMenuModule, MatDialogModule, FfToastComponent, ReportIssueDialogComponent],
  templateUrl: './app-shell.html',
  styles: [`
    :host { display: block; height: 100%; }
    /* ::ng-deep so height reaches routed component hosts (encapsulation otherwise blocks it) */
    :host ::ng-deep .app-outlet-host > *:not(router-outlet) {
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      min-height: 0;
      height: 100%;
      overflow: hidden;
    }

    /* Cab-dashboard sidebar: dark slate, amber "load" marker on the active item. */
    .app-nav {
      background-color: var(--ff-nav-bg);
      color: var(--ff-nav-text);
      border-right: 1px solid var(--ff-nav-border);
    }
    .app-nav--drawer {
      position: fixed;
      inset: 0 auto 0 0;
      width: min(18rem, 86vw);
      transform: translateX(-100%);
      transition: transform 220ms var(--ff-easing);
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.35);
    }
    .app-nav--drawer.app-nav--open { transform: translateX(0); }
    .app-nav-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(10, 16, 26, 0.55);
      z-index: 45;
    }
    @media (prefers-reduced-motion: reduce) {
      .app-nav--drawer { transition: none; }
    }

    .app-nav-lockup {
      border-bottom: 1px solid var(--ff-nav-border);
    }

    /* Tenant identity: bold amber initials above the product name. */
    .app-tenant-initials {
      font-size: 1.5rem;
      line-height: 1;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: var(--ff-accent-amber);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .app-tenant-initials--long { font-size: 1.2rem; letter-spacing: 0.05em; }
    .app-product-name {
      margin-top: 4px;
      font-size: 0.8125rem;
      font-weight: 600;
      letter-spacing: 0.01em;
      color: #e6ebf2;
    }
    .app-tenant-chip-text { font-size: 0.8rem; font-weight: 700; letter-spacing: 0.02em; }
    .app-tenant-chip-text--long { font-size: 0.62rem; }
    .app-tenant-pill {
      flex-shrink: 0;
      padding: 3px 8px;
      border-radius: 6px;
      background: var(--ff-nav-bg);
      color: var(--ff-accent-amber);
      font-size: 0.75rem;
      font-weight: 700;
      letter-spacing: 0.06em;
    }

    /* Renewal banner: amber, calm, one line on desktop, wraps on phones. */
    .app-sub-banner {
      display: flex; align-items: center; gap: 10px; padding: 8px 12px 8px 14px;
      background: #fff6e0; color: #6b4300; border-bottom: 1px solid #f3d38a;
    }
    :host-context(.dark) .app-sub-banner { background: #3a2a06; color: #ffd98a; border-bottom-color: #5c430d; }
    .app-sub-banner__btn {
      flex-shrink: 0; height: 32px; padding: 0 12px; border-radius: 8px; display: inline-flex; align-items: center;
      background: #172231; color: #fff; font-size: 12px; font-weight: 600; text-decoration: none;
    }
    .app-sub-banner__close { flex-shrink: 0; width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center; border-radius: 8px; }
    .app-sub-banner__close:hover { background: rgba(0,0,0,0.06); }
    @media (max-width: 639px) { .app-sub-banner__detail { display: block; } }

    .app-nav-chip {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      color: #1a1405;
    }
    .app-nav-chip:has(.app-tenant-chip-text) { background-color: var(--ff-accent-amber); }

    .app-nav-group {
      margin-top: 1rem;
    }
    .app-nav-group:first-child {
      margin-top: 0;
    }

    .app-nav-group-label {
      font-size: 12px;
      font-weight: 500;
      color: var(--ff-nav-muted);
    }

    .app-nav-item {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      height: 40px;
      padding: 0 10px;
      border-radius: 8px;
      border-left: 3px solid transparent;
      color: var(--ff-nav-text);
      font-size: 0.875rem;
      min-height: 44px;
      text-decoration: none;
      position: relative;
      transition: background-color 120ms ease;
    }
    .app-nav-item:hover:not(.app-nav-item--active) {
      background-color: var(--ff-nav-hover);
      color: #fff;
    }
    .app-nav-item:focus-visible {
      outline: 2px solid var(--ff-accent-amber);
      outline-offset: -2px;
    }
    .app-nav-item--active {
      background-color: var(--ff-nav-active);
      color: #fff;
      border-left-color: var(--ff-accent-amber);
      font-weight: 600;
    }
    .app-nav-item--active .material-symbols-outlined {
      color: var(--ff-accent-amber);
    }

    .app-nav-badge {
      margin-left: auto;
      background-color: var(--ff-color-primary-50);
      color: var(--ff-color-primary-600);
      font-size: 10px;
      font-weight: 700;
      padding: 0.125rem 0.5rem;
      border-radius: 9999px;
    }

    .app-nav-collapse {
      border-top: 1px solid var(--ff-nav-border);
    }
    .app-nav-collapse-btn {
      height: 40px;
      border-radius: 8px;
      color: var(--ff-nav-muted);
      transition: background-color 120ms ease;
    }
    .app-nav-collapse-btn:hover {
      background-color: var(--ff-nav-hover);
      color: #fff;
    }
  `]
})
export class AppShellComponent implements OnDestroy {
  /** Role permissions: menu items of modules the role cannot view are hidden (the server enforces them too). */
  perms = inject(PermissionStore);
  private permsLoaded = (() => { setTimeout(() => this.perms.load()); return true; })();
  private router = inject(Router);
  private theme = inject(FfThemeService);
  private auth = inject(AuthService);
  readonly features = inject(FeatureService);
  private masterService = inject(MasterService);
  private bookingService = inject(BookingMgmtService);
  private tripService = inject(TripMgmtService);
  private dialog = inject(MatDialog);

  @ViewChild('globalSearchInput') globalSearchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('paletteInput') paletteInput?: ElementRef<HTMLInputElement>;

  sidebarCollapsed = signal<boolean>(false);
  /** Below 1024px the sidebar becomes an off-canvas drawer. */
  private mobileQuery = typeof window !== 'undefined' ? window.matchMedia('(max-width: 1023px)') : null;
  isMobile = signal<boolean>(this.mobileQuery?.matches ?? false);
  mobileNavOpen = signal<boolean>(false);
  /** Company initials for the signed-in user ("PKC"); platform operators see PLATFORM. */
  readonly tenantInitials = computed(() => {
    const roles = this.auth.currentUser()?.roles || [];
    if (roles.includes('SUPER_ADMIN')) return 'PLATFORM';
    const b = this.auth.tenantBrand();
    return (b?.shortName || '').toUpperCase();
  });
  readonly logoPreview = inject(LogoPreviewService);
  readonly tenantLogo = computed(() => {
    const roles = this.auth.currentUser()?.roles || [];
    if (roles.includes('SUPER_ADMIN')) return null;
    return this.auth.tenantBrand()?.logo || null;
  });
  readonly tenantFullName = computed(() => {
    const roles = this.auth.currentUser()?.roles || [];
    if (roles.includes('SUPER_ADMIN')) return 'TransaFlow platform administration';
    return this.auth.tenantBrand()?.companyName || '';
  });

  /** Hidden until tomorrow once the user closes it (reappears daily until renewed). */
  private noticeDismissedOn = signal<string | null>(localStorage.getItem('subNoticeDismissed'));

  readonly subscriptionNotice = computed(() => {
    const today = new Date().toISOString().slice(0, 10);
    if (this.noticeDismissedOn() === today) return null;
    const roles = this.auth.currentUser()?.roles || [];
    const b = this.auth.tenantBrand();
    if (!b) return null;
    const fmt = (d?: string | null) => d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
    const when = (n: number) => n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;

    if (roles.includes('SUPER_ADMIN')) {
      const list = b.expiringClients || [];
      if (!list.length) return null;
      const names = list.slice(0, 3).map(c => `${c.shortName || c.name} (${when(c.daysLeft)})`).join(', ');
      return {
        title: `${list.length} client subscription${list.length > 1 ? 's end' : ' ends'} soon:`,
        detail: names + (list.length > 3 ? ` and ${list.length - 3} more.` : '.'),
        action: { label: 'View clients', route: '/platform-admin/companies' }
      };
    }
    if (!b.subscriptionExpiringSoon || b.subscriptionDaysLeft == null) return null;
    const isAdmin = roles.includes('COMPANY_ADMIN') || roles.includes('ADMIN');
    return {
      title: `Your TransaFlow subscription ends ${when(b.subscriptionDaysLeft)} (${fmt(b.subscriptionEndDate)}).`,
      detail: isAdmin
        ? 'Renew now to avoid interruption — after the end date only the company admin can sign in, to renew.'
        : 'Please ask your company admin to renew, or access will stop after the end date.',
      action: isAdmin ? { label: 'Renew now', route: '/renewal' } : null
    };
  });

  dismissSubscriptionNotice(): void {
    const today = new Date().toISOString().slice(0, 10);
    localStorage.setItem('subNoticeDismissed', today);
    this.noticeDismissedOn.set(today);
  }

  /** Collapsed rail only on desktop; the phone drawer always shows labels. */
  navCollapsed = computed(() => !this.isMobile() && this.sidebarCollapsed());
  activeRoute = signal<string>('/');
  readonly isDarkMode = this.theme.isDark;

  searchOpen = signal(false);
  searchQuery = signal('');
  searchLoading = signal(false);
  searchHits = signal<SearchHit[]>([]);
  private searchTerm$ = new Subject<string>();
  private destroy$ = new Subject<void>();

  /** Live profile from AuthService (login / localStorage / /auth/profile). */
  readonly userProfile = computed(() => {
    const user = this.auth.currentUser();
    const roles = user?.roles?.length ? user.roles : [];
    const desc = user?.description || '';
    let avatar: string | null = null;
    if (desc.includes('|||')) {
      avatar = desc.split('|||')[0];
    } else if (desc.startsWith('data:image/')) {
      avatar = desc;
    }
    return {
      name: user?.name || user?.username || 'User',
      role: roles.length ? roles.join(', ') : 'User',
      email: user?.email || user?.username || '',
      username: user?.username || '',
      avatar: avatar
    };
  });

  /** Help & Support: "Report an issue" popup + what the user is looking at (module / screen from the menu). */
  readonly supportCtx = inject(SupportContextService);
  readonly currentMenuItem = computed(() => {
    const url = (this.activeRoute() || '').split('?')[0];
    let best: { group: string; item: MenuItem } | null = null;
    for (const g of this.menuGroups()) for (const it of g.items) {
      if (url === it.route || url.startsWith(it.route + '/')) {
        if (!best || it.route.length > best.item.route.length) best = { group: g.groupName, item: it };
      }
    }
    return best;
  });
  readonly currentModule = computed(() => this.currentMenuItem()?.item.label || '');
  readonly currentScreen = computed(() => {
    const hit = this.currentMenuItem();
    const url = (this.activeRoute() || '').split('?')[0];
    if (!hit) return url;
    const rest = url.slice(hit.item.route.length).replace(/^\//, '');
    return rest ? `${hit.item.label} › ${rest}` : hit.item.label;
  });

  // ---- Notification bell (support activity), refreshed every 60 s while the tab is visible ----
  private supportApi = inject(SupportService);
  readonly bell = signal<{ unread: number; items: any[]; criticalOpen?: number }>({ unread: 0, items: [] });
  readonly criticalBannerHidden = signal(false);
  private bellTimer: ReturnType<typeof setInterval> | null = null;
  readonly showBell = computed(() => this.isSuperAdmin() || !this.isDriverOnly());

  refreshBell(): void {
    if (!this.showBell() || !localStorage.getItem('token')) return;
    this.supportApi.notifications(this.isSuperAdmin()).subscribe({
      next: r => { if (r?.data) this.bell.set({ unread: Number(r.data.unread || 0), items: r.data.items || [], criticalOpen: Number(r.data.criticalOpen || 0) }); },
      error: () => {}
    });
  }
  private startBell(): void {
    this.refreshBell();
    if (this.bellTimer) clearInterval(this.bellTimer);
    this.bellTimer = setInterval(() => { if (document.visibilityState === 'visible') this.refreshBell(); }, 60000);
  }
  openBellItem(item: any): void {
    const url = this.isSuperAdmin() ? '/platform-admin/tickets' : '/support';
    this.router.navigate([url], { queryParams: { t: item.id } }).then(() => setTimeout(() => this.refreshBell(), 1500));
  }
  bellReason(r: string): string {
    return ({ SUPPORT_REPLIED: 'Support replied', WAITING_FOR_YOU: 'Support needs your reply', RESOLVED: 'Marked resolved — please confirm',
      NEW_TICKET: 'New ticket', CLIENT_REPLIED: 'Client replied', ASSIGNED_TO_YOU: 'Assigned to you' } as any)[r] || r;
  }

  readonly isSuperAdmin = computed(() => {
    const user = this.auth.currentUser();
    const roles = user?.roles || [];
    return roles.includes('SUPER_ADMIN');
  });

  menuGroups = signal<MenuGroup[]>([
    {
      groupName: 'MASTERS',
      items: [
        { label: 'Branch Master', route: '/masters', icon: 'store' },
        { label: 'Customer Master', route: '/customers', icon: 'group' },
        { label: 'Vehicle Master', route: '/vehicles', icon: 'local_shipping' },
        { label: 'Driver Master', route: '/drivers', icon: 'person' },
        { label: 'Material & Quarry', route: '/materials-quarries', icon: 'category' },
        { label: 'Supplier Master', route: '/suppliers', icon: 'storefront' }
      ]
    },
    {
      groupName: 'OPERATIONS',
      items: [
        { label: 'Quick Trip', route: '/quick-trip', icon: 'bolt' },
        { label: 'Bookings', route: '/bookings', icon: 'receipt_long' },
        { label: 'Trips & Dispatch', route: '/trips-planning', icon: 'map' },
        { label: 'Fuel', route: '/fuel-logs', icon: 'local_gas_station' },
        { label: 'Expenses', route: '/expense-logs', icon: 'account_balance_wallet' }
      ]
    },
    {
      groupName: 'MAINTENANCE & STORES',
      items: [
        { label: 'Maintenance Requests', route: '/maintenance-requests', icon: 'report' },
        { label: 'Work Orders', route: '/work-orders', icon: 'handyman' },
        { label: 'Spare Parts', route: '/spare-parts', icon: 'inventory_2' },
        { label: 'Warehouses', route: '/inventory/warehouses', icon: 'warehouse' },
        { label: 'Stock', route: '/inventory/stock', icon: 'inventory' },
        { label: 'Inventory Transactions', route: '/inventory/transactions', icon: 'swap_horiz' }
      ]
    },
    {
      groupName: 'FINANCE',
      items: [
        { label: 'Invoices', route: '/billing-invoices', icon: 'description' },
        { label: 'Customer Receipts', route: '/payment-logs', icon: 'payments' },
        { label: 'Supplier Bills & Payments', route: '/payables', icon: 'request_quote' },
        { label: 'Driver Payroll', route: '/driver-payroll', icon: 'badge' },
        { label: 'Accounts', route: '/accounts-ledger', icon: 'account_balance' }
      ]
    },
    {
      groupName: 'HELP',
      items: [
        { label: 'Help & Support', route: '/support', icon: 'support_agent' }
      ]
    },
    {
      // Optional add-on (Platform Admin → Feature Access); admins only. Kept apart from business screens.
      groupName: 'PERSONAL',
      items: [
        { label: 'Family Expenses', route: '/family-expenses', icon: 'family_restroom' }
      ]
    },
    {
      groupName: 'REPORTS',
      items: [
        { label: 'Reports', route: '/reports', icon: 'assessment' },
        { label: 'Financial Statements', route: '/reports-bi', icon: 'query_stats' }
      ]
    },
    {
      groupName: 'ADMIN',
      items: [
        { label: 'Users & Roles', route: '/users-roles', icon: 'manage_accounts' },
        { label: 'Dropdown Lists', route: '/lookup-values', icon: 'list_alt' },
        { label: 'System Settings', route: '/company-admin', icon: 'settings' }
      ]
    }
  ]);

  /** Menu after subscription feature access (modules not in the client's plan are hidden). */
  readonly visibleMenuGroups = computed(() => {
    this.features.disabled();
    return this.filteredMenuGroups()
      .map((g: any) => ({ ...g, items: g.items.filter((i: any) => this.features.routeAllowed(i.route)) }))
      .filter((g: any) => g.items.length > 0);
  });

  readonly filteredMenuGroups = computed(() => {
    const groups = this.menuGroups();
    const currentUser = this.auth.currentUser();
    const roles = currentUser?.roles || [];
    
    if (roles.includes('SUPER_ADMIN')) {
      // Platform operator menu: grouped by what a SaaS operator does day to day.
      return [
        { groupName: 'OVERVIEW', items: [
          { label: 'Dashboard', route: '/platform-admin/dashboard', icon: 'space_dashboard' }
        ]},
        { groupName: 'TENANTS', items: [
          { label: 'Clients & Companies', route: '/platform-admin/companies', icon: 'business' },
          { label: 'Subscriptions & Plans', route: '/platform-admin/subscriptions', icon: 'card_membership' },
          { label: 'Licenses', route: '/platform-admin/licenses', icon: 'vpn_key' },
          { label: 'Client Plans', route: '/platform-admin/client-plans', icon: 'workspace_premium' },
          { label: 'Feature Access', route: '/platform-admin/features', icon: 'toggle_on' },
          { label: 'Billing Invoices', route: '/platform-admin/billing', icon: 'receipt' }
        ]},
        { groupName: 'ACCESS & SECURITY', items: [
          { label: 'Users & Sessions', route: '/platform-admin/users', icon: 'people' },
          { label: 'Audit Logs', route: '/platform-admin/audit', icon: 'history' }
        ]},
        { groupName: 'SUPPORT', items: [
          { label: 'Support Tickets', route: '/platform-admin/tickets', icon: 'contact_support' },
          { label: 'Announcements', route: '/platform-admin/announcements', icon: 'campaign' }
        ]},
        { groupName: 'SYSTEM', items: [
          { label: 'System Settings', route: '/platform-admin/settings', icon: 'settings_suggest' },
          { label: 'Backup & Data Export', route: '/platform-admin/backups', icon: 'backup' }
        ]}
      ];
    }
    const staffRoles = roles.filter(r => r !== 'DRIVER');
    // Driver app login: only what the server lets a driver use.
    if (roles.includes('DRIVER') && staffRoles.length === 0) {
      return [{
        groupName: 'MY WORK',
        items: [
          { label: 'My Trips · என் பயணங்கள்', route: '/driver-app', icon: 'local_shipping' },
          { label: 'My Bata · என் பேட்டா', route: '/driver-app', queryParams: { tab: 'bata' }, icon: 'payments' },
          { label: 'Fuel Request · டீசல்', route: '/driver-app', queryParams: { tab: 'fuel' }, icon: 'local_gas_station' },
          { label: 'My Salary · சம்பளம்', route: '/driver-payroll', icon: 'badge' },
          { label: 'Maintenance · பழுது', route: '/maintenance-requests', icon: 'report' }
        ]
      }];
    }
    // Users, roles and company settings are for admins only (the API enforces the same).
    const isAdmin = roles.some(r => r === 'COMPANY_ADMIN' || r === 'ADMIN');
    if (!isAdmin) {
      return groups
        .map(g => ({ ...g, items: g.items.filter(i => !['/users-roles', '/company-admin', '/lookup-values', '/family-expenses'].includes(i.route)) }))
        .filter(g => g.items.length > 0);
    }
    return groups;
  });

  /** Dashboard and settings shortcuts are hidden for driver-only logins. */
  readonly isDriverOnly = computed(() => {
    const roles = this.auth.currentUser()?.roles || [];
    return roles.includes('DRIVER') && roles.every(r => r === 'DRIVER');
  });
  readonly isCompanyAdmin = computed(() => {
    const roles = this.auth.currentUser()?.roles || [];
    return roles.some(r => r === 'COMPANY_ADMIN' || r === 'ADMIN' || r === 'SUPER_ADMIN');
  });

  breadcrumbs = computed(() => {
    const url = (this.activeRoute() || "").split("?")[0].split("#")[0];
    if (url === '/' || url === '/dashboard' || url === '') {
      return ['Dashboard'];
    }
    return ['Dashboard', ...url.split('/').filter(x => x).map(segment => {
      if (segment === 'platform-admin') return 'Platform Admin';
      if (segment === 'vehicles') return 'Vehicle Master';
      if (segment === 'drivers') return 'Driver Master';
      if (segment === 'customers') return 'Customer Master';
      if (segment === 'masters') return 'Branch Master';
      if (segment === 'materials-quarries') return 'Material & Quarry';
      if (segment === 'quick-trip') return 'Quick Trip';
      if (segment === 'bookings') return 'Bookings';
      if (segment === 'trips-planning') return 'Trips & Dispatch';
      if (segment === 'fuel-logs') return 'Fuel';
      if (segment === 'work-orders') return 'Work Orders';
      if (segment === 'maintenance-requests') return 'Maintenance Requests';
      if (segment === 'spare-parts') return 'Spare Parts';
      if (segment === 'inventory') return 'Inventory';
      if (segment === 'warehouses') return 'Warehouses';
      if (segment === 'stock') return 'Stock';
      if (segment === 'transactions') return 'Inventory Transactions';
      if (segment === 'opening-balance') return 'Opening Stock';
      if (segment === 'receipt') return 'Receive Stock';
      if (segment === 'expense-logs') return 'Expenses';
      if (segment === 'family-expenses') return 'Family Expenses';
      if (segment === 'billing-invoices') return 'Invoices';
      if (segment === 'payment-logs') return 'Customer Receipts';
      if (segment === 'accounts-ledger') return 'Accounts';
      if (segment === 'reports-bi') return 'Financial Statements';
      if (segment === 'reports') return 'Reports';
      if (segment === 'payables') return 'Supplier Bills & Payments';
      if (segment === 'suppliers') return 'Supplier Master';
      if (segment === 'lookup-values') return 'Dropdown Lists';
      if (segment === 'users-roles') return 'Users & Roles';
      if (segment === 'company-admin') return 'System Settings';
      return segment.charAt(0).toUpperCase() + segment.slice(1);
    })];
  });

  constructor() {
    this.theme.loadPersisted();
    this.refreshProfile();
    this.auth.refreshTenantBrand();
    this.features.load(true);
    this.startBell();

    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      takeUntil(this.destroy$)
    ).subscribe((event: any) => {
      this.activeRoute.set(event.urlAfterRedirects);
      this.mobileNavOpen.set(false);
    });
    this.mobileQuery?.addEventListener('change', e => {
      this.isMobile.set(e.matches);
      if (!e.matches) this.mobileNavOpen.set(false);
    });

    this.searchTerm$.pipe(
      debounceTime(280),
      distinctUntilChanged(),
      switchMap(term => this.runSearch(term)),
      takeUntil(this.destroy$)
    ).subscribe(hits => {
      this.searchHits.set(hits);
      this.searchLoading.set(false);
    });
  }

  ngOnDestroy(): void {
    if (this.bellTimer) clearInterval(this.bellTimer);
    this.destroy$.next();
    this.destroy$.complete();
  }

  @HostListener('document:keydown', ['$event'])
  onGlobalKeydown(event: KeyboardEvent): void {
    const key = event.key?.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && key === 'k') {
      event.preventDefault();
      this.openSearch();
      return;
    }
    if (key === 'escape' && this.searchOpen()) {
      event.preventDefault();
      this.closeSearch();
    }
  }

  openSearch(): void {
    this.searchOpen.set(true);
    if (!this.searchQuery().trim()) {
      this.searchHits.set(this.menuHits(''));
    }
    setTimeout(() => this.paletteInput?.nativeElement?.focus(), 0);
  }

  closeSearch(): void {
    this.searchOpen.set(false);
    this.searchQuery.set('');
    this.searchHits.set([]);
    this.searchLoading.set(false);
  }

  onSearchInput(value: string): void {
    this.searchQuery.set(value);
    const term = value.trim();
    if (!term) {
      this.searchHits.set(this.menuHits(''));
      this.searchLoading.set(false);
      return;
    }
    this.searchLoading.set(true);
    this.searchTerm$.next(term);
  }

  selectHit(hit: SearchHit): void {
    this.closeSearch();
    this.router.navigateByUrl(hit.route);
  }

  private companyId(): number {
    return resolveTenantCompanyId();
  }

  private menuHits(term: string): SearchHit[] {
    const q = term.toLowerCase();
    const pages: SearchHit[] = [
      { id: 'page-dashboard', category: 'Page', title: 'Dashboard', subtitle: 'Overview & KPIs', icon: 'dashboard', route: '/dashboard' },
      ...this.menuGroups().flatMap(g =>
        g.items.map(item => ({
          id: `page-${item.route}`,
          category: 'Page',
          title: item.label,
          subtitle: g.groupName,
          icon: item.icon,
          route: item.route
        }))
      )
    ];
    if (!q) return pages.slice(0, 8);
    return pages.filter(p =>
      p.title.toLowerCase().includes(q) || p.subtitle.toLowerCase().includes(q)
    );
  }

  private runSearch(term: string) {
    const q = term.toLowerCase();
    const companyId = this.companyId();
    const empty = { success: true, data: { content: [] as any[] } };

    return forkJoin({
      vehicles: this.masterService.getMasters<any>('vehicles', companyId, { search: term, size: 5, page: 0 }).pipe(catchError(() => of(empty))),
      drivers: this.masterService.getMasters<any>('drivers', companyId, { search: term, size: 5, page: 0 }).pipe(catchError(() => of(empty))),
      customers: this.masterService.getMasters<any>('customers', companyId, { search: term, size: 5, page: 0 }).pipe(catchError(() => of(empty))),
      bookings: this.bookingService.getBookings({ companyId, size: 30, page: 0 }).pipe(catchError(() => of(empty))),
      trips: this.tripService.getTrips({ companyId, size: 30, page: 0 }).pipe(catchError(() => of(empty)))
    }).pipe(
      switchMap(({ vehicles, drivers, customers, bookings, trips }) => {
        const hits: SearchHit[] = [...this.menuHits(term)];

        for (const v of vehicles?.data?.content || []) {
          hits.push({
            id: `vehicle-${v.id}`,
            category: 'Vehicle',
            title: v.code || v.name || `Vehicle #${v.id}`,
            subtitle: [v.name, v.model, v.status].filter(Boolean).join(' · '),
            icon: 'local_shipping',
            route: '/vehicles'
          });
        }
        for (const d of drivers?.data?.content || []) {
          hits.push({
            id: `driver-${d.id}`,
            category: 'Driver',
            title: d.name || d.code || `Driver #${d.id}`,
            subtitle: [d.code, d.licenseNumber, d.phoneNumber].filter(Boolean).join(' · '),
            icon: 'person',
            route: '/drivers'
          });
        }
        for (const c of customers?.data?.content || []) {
          hits.push({
            id: `customer-${c.id}`,
            category: 'Customer',
            title: c.name || c.code || `Customer #${c.id}`,
            subtitle: [c.code, c.phone, c.gstNumber].filter(Boolean).join(' · '),
            icon: 'group',
            route: '/customers'
          });
        }

        const bookingRows = bookings?.data?.content || [];
        for (const b of bookingRows) {
          const hay = `${b.bookingNumber || ''} ${b.code || ''} ${b.customer?.name || ''} ${b.status || ''}`.toLowerCase();
          if (!hay.includes(q)) continue;
          hits.push({
            id: `booking-${b.id}`,
            category: 'Booking',
            title: b.bookingNumber || b.code || `Booking #${b.id}`,
            subtitle: [b.customer?.name, b.status].filter(Boolean).join(' · '),
            icon: 'receipt_long',
            route: '/bookings'
          });
        }

        const tripRows = trips?.data?.content || [];
        for (const t of tripRows) {
          const hay = `${t.tripNumber || ''} ${t.code || ''} ${t.booking?.bookingNumber || ''} ${t.vehicle?.name || ''} ${t.driver?.name || ''} ${t.status || ''}`.toLowerCase();
          if (!hay.includes(q)) continue;
          hits.push({
            id: `trip-${t.id}`,
            category: 'Trip',
            title: t.tripNumber || t.code || `Trip #${t.id}`,
            subtitle: [t.booking?.bookingNumber, t.status].filter(Boolean).join(' · '),
            icon: 'map',
            route: '/trips-planning'
          });
        }

        return of(hits.slice(0, 20));
      })
    );
  }

  private refreshProfile(): void {
    if (!this.auth.isAuthenticated()) return;
    this.auth.getProfile().subscribe({
      error: () => {
        // Keep login/localStorage values if profile fetch fails
      }
    });
  }

  toggleSidebar() {
    if (this.isMobile()) {
      this.mobileNavOpen.update(v => !v);
      return;
    }
    this.sidebarCollapsed.update(val => !val);
  }

  closeMobileNav() {
    this.mobileNavOpen.set(false);
  }

  toggleTheme() {
    this.theme.toggleTheme();
  }

  logout() {
    const dialogRef = this.dialog.open(ConfirmationDialogComponent, {
      width: '380px',
      maxWidth: 'calc(100vw - 32px)',
      data: {
        title: 'Sign Out Confirm',
        message: 'Are you sure you want to end your current session and sign out of TransaFlow?',
        confirmText: 'Sign Out',
        cancelText: 'Cancel',
        type: 'danger'
      }
    });

    dialogRef.afterClosed().subscribe(confirmed => {
      if (confirmed) {
        this.auth.logout().subscribe({
          next: () => {
            this.auth.clearLocalSession();
            this.router.navigate(['/login']);
          },
          error: () => {
            this.auth.clearLocalSession();
            this.router.navigate(['/login']);
          }
        });
      }
    });
  }
}
