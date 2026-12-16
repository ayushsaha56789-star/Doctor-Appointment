import { Injectable, computed, inject } from '@angular/core';
import { FAQS, HEALTH_TIPS, TESTIMONIALS } from '@mock-data/index';
import type { FaqItem, ID, Role, SupportTicket, TicketCategory } from '@models';
import { uid } from '@shared/utils/ids';
import { AuthService } from './auth.service';
import { DbService, latency } from './db.service';
import { NotificationService } from './notification.service';

export interface TicketInput {
  name: string;
  email: string;
  category: TicketCategory;
  subject: string;
  message: string;
}

/** Help center content and support tickets (stored locally; no email is sent). */
@Injectable({ providedIn: 'root' })
export class SupportService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly notifications = inject(NotificationService);

  readonly faqs: readonly FaqItem[] = FAQS;
  readonly tips = HEALTH_TIPS;
  readonly testimonials = TESTIMONIALS;

  readonly tickets = computed(() => [...this.db.select('tickets')()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  readonly mine = computed(() => {
    const id = this.auth.user()?.id;
    return id ? this.tickets().filter((t) => t.userId === id) : [];
  });

  faqsFor(role: Role | null): FaqItem[] {
    return this.faqs.filter((f) => !f.roles || (role && f.roles.includes(role)));
  }

  async create(input: TicketInput): Promise<SupportTicket> {
    await latency(500, 900);
    const now = new Date().toISOString();
    const reference = `TKT-${1000 + this.db.snapshot('tickets').length + Math.floor(Math.random() * 90)}`;
    const ticket: SupportTicket = { ...input, id: uid('tkt'), reference, userId: this.auth.user()?.id, status: 'open', createdAt: now, updatedAt: now };
    this.db.insert('tickets', ticket);
    this.notifications.pushToAdmins({
      type: 'system',
      title: { en: `New support ticket ${reference}`, hi: `नया सहायता टिकट ${reference}` },
      body: { en: `${input.name}: ${input.subject}`, hi: `${input.name}: ${input.subject}` },
      link: '/admin/activity',
    });
    this.db.log({ actor: this.auth.actor(), action: 'ticket.created', target: reference, details: input.subject });
    return ticket;
  }

  async setStatus(id: ID, status: SupportTicket['status']): Promise<void> {
    await latency();
    const t = this.db.patch('tickets', id, { status, updatedAt: new Date().toISOString() });
    if (t) this.db.log({ actor: this.auth.actor(), action: `ticket.${status}`, target: t.reference });
  }
}
