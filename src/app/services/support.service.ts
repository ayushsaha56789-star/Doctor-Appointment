import { Injectable, computed, inject } from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import { BackendService } from '@core/api/backend.service';
import { FAQS, HEALTH_TIPS, TESTIMONIALS } from '@mock-data/index';
import type { FaqItem, ID, ISODateTime, Role, SupportTicket, TicketCategory } from '@models';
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

/** A ticket as the server returns it. */
interface TicketView {
  id: ID;
  reference: string;
  name: string;
  email: string;
  category: TicketCategory;
  subject: string;
  message: string;
  status: SupportTicket['status'];
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/** Help center content and support tickets (kept by the server, or in this browser; no email is sent). */
@Injectable({ providedIn: 'root' })
export class SupportService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly notifications = inject(NotificationService);
  private readonly backend = inject(BackendService);
  private readonly api = inject(ApiClient);

  readonly faqs: readonly FaqItem[] = FAQS;
  readonly tips = HEALTH_TIPS;
  readonly testimonials = TESTIMONIALS;

  readonly tickets = computed(() => [...this.db.select('tickets')()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  readonly mine = computed(() => {
    const id = this.auth.user()?.id;
    return id ? this.tickets().filter((t) => t.userId === id) : [];
  });

  /**
   * The FAQs for a role. With the server, an answer that differs there (where data is kept, the video
   * call) is used instead, and the video answer mentions the relay when the server has one.
   */
  faqsFor(role: Role | null): FaqItem[] {
    const api = this.backend.isApi();
    const relay = api && this.backend.config()?.videoRelay === true;
    return this.faqs
      .filter((f) => !f.roles || (role && f.roles.includes(role)))
      .map((f) => (relay && f.aRelay ? { ...f, a: f.aRelay } : api && f.aServer ? { ...f, a: f.aServer } : f));
  }

  /** With the server: reads the signed-in account's tickets into the cache. */
  async loadMine(): Promise<void> {
    const userId = this.auth.user()?.id;
    if (!this.backend.isApi() || !userId) return;
    const views = await this.api.get<TicketView[]>('/api/support/tickets');
    if (this.auth.user()?.id !== userId) return;
    const ids = new Set(views.map((v) => v.id));
    this.db.update('tickets', (all) => all.filter((t) => t.userId !== userId || ids.has(t.id)));
    this.db.upsertMany('tickets', views.map((v) => ({ ...v, userId })));
  }

  /** Sends a message to support; the server limits how many a guest's address can send. */
  async create(input: TicketInput): Promise<SupportTicket> {
    if (this.backend.isApi()) {
      const userId = this.auth.user()?.id;
      const view = await this.api.post<TicketView>(userId ? '/api/support/tickets' : '/api/support/guest-tickets', input, { auth: !!userId });
      const ticket: SupportTicket = { ...view, userId };
      this.db.upsert('tickets', ticket);
      return ticket;
    }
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
