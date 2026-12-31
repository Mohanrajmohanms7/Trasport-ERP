import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { FfNotificationService } from '../../shared-ui/infrastructure/services/ff-notification.service';
import { LogoPreviewService } from '../../shared/logo-upload/logo-preview';

@Component({
  selector: 'app-renewal',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './renewal.html',
  styles: [`
    .plan-card {
      transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
    }
    .plan-card:hover {
      transform: translateY(-2px);
    }
  `]
})
export class RenewalComponent implements OnInit {
  private authService = inject(AuthService);
  private router = inject(Router);
  readonly logoPreview = inject(LogoPreviewService);
  private notify = inject(FfNotificationService);

  plans = signal<any[]>([]);
  selectedPlan = signal<any | null>(null);
  paymentMethod = 'UPI';
  loading = signal<boolean>(false);
  errorMessage = signal<string>('');
  successMessage = signal<string>('');
  copied = signal<boolean>(false);
  currentUser = this.authService.currentUser;
  brand = this.authService.tenantBrand;

  readonly isExpired = computed(() => Boolean(this.currentUser()?.subscriptionExpired));
  readonly isSuperAdmin = computed(() => (this.currentUser()?.roles || []).includes('SUPER_ADMIN'));

  paymentMethods = [
    { value: 'UPI', label: 'UPI / QR Code' },
    { value: 'BANK_TRANSFER', label: 'Bank Transfer (NEFT / IMPS)' },
    { value: 'CARD', label: 'Credit / Debit Card' },
    { value: 'CASH', label: 'Cash' }
  ];

  ngOnInit(): void {
    this.authService.refreshTenantBrand();
    this.loadPlans();
  }

  loadPlans(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.authService.getActivePlans().subscribe({
      next: (res) => {
        if (res.success && res.data) {
          const sorted = [...res.data].sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
          this.plans.set(sorted);
          if (sorted.length > 0 && !this.selectedPlan()) {
            this.selectedPlan.set(sorted[0]);
          }
        } else {
          this.errorMessage.set(res.message || 'Could not load subscription plans.');
        }
        this.loading.set(false);
      },
      error: (err) => {
        this.errorMessage.set('Could not load subscription plans: ' + (err.error?.message || err.message || 'Please try again.'));
        this.loading.set(false);
      }
    });
  }

  selectPlan(plan: any): void {
    this.selectedPlan.set(plan);
    this.copied.set(false);
  }

  formatLimit(val: number | null | undefined, label: string): string {
    if (val == null || Number(val) <= 0) return `Unlimited ${label}`;
    return `${val} ${label}`;
  }

  periodLabel(period: string | null | undefined): string {
    const p = (period || 'MONTHLY').toUpperCase();
    if (p.includes('YEAR')) return 'year';
    if (p.includes('QUARTER')) return 'quarter';
    if (p.includes('TRIAL')) return 'trial';
    return 'month';
  }

  copyRenewalRequest(): void {
    const plan = this.selectedPlan();
    if (!plan) return;
    const company = this.brand()?.companyName || this.currentUser()?.username || 'My Company';
    const text = `TransaFlow Renewal Request\nCompany: ${company}\nPlan: ${plan.name} (${plan.code})\nAmount: ₹${plan.price} / ${this.periodLabel(plan.billingPeriod)}\nPreferred Payment: ${this.paymentMethod}`;
    navigator.clipboard?.writeText(text).then(
      () => {
        this.copied.set(true);
        this.notify.success('Renewal request copied! Share it with TransaFlow support.');
      },
      () => this.notify.warning('Could not copy automatically — please share the plan name with support.')
    );
  }

  renew(): void {
    const plan = this.selectedPlan();
    if (!plan || !this.isSuperAdmin()) return;

    this.loading.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    this.authService.renewSubscription(plan.id, this.paymentMethod).subscribe({
      next: (res) => {
        if (res.success) {
          this.successMessage.set('Subscription renewed successfully.');
          this.authService.setSubscriptionExpired(false);
          this.authService.refreshTenantBrand();
          setTimeout(() => this.router.navigate(['/']), 1200);
        } else {
          this.errorMessage.set(res.message || 'Renewal failed. Please check details.');
          this.loading.set(false);
        }
      },
      error: (err) => {
        this.errorMessage.set(err.error?.errors?.[0] || err.error?.message || 'Failed to process renewal.');
        this.loading.set(false);
      }
    });
  }

  logout(): void {
    this.authService.logout().subscribe({
      next: () => this.router.navigate(['/login']),
      error: () => {
        this.authService.clearLocalSession();
        this.router.navigate(['/login']);
      }
    });
  }
}
