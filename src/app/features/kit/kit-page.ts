import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ConfettiService } from '@core/confetti.service';
import { ConfirmService } from '@core/confirm.service';
import { I18nService } from '@core/i18n/i18n.service';
import { SettingsService, ThemePref } from '@core/settings.service';
import { ToastService } from '@core/toast.service';
import type { DayAvailability, ISODate, PortraitSeed, Slot, Tone } from '@models';
import { CountUp } from '@shared/directives/count-up';
import { Reveal } from '@shared/directives/reveal';
import { InrPipe } from '@shared/pipes/format.pipes';
import { Accordion, AccordionItem } from '@shared/ui/accordion';
import { Avatar } from '@shared/ui/avatar';
import { Calendar } from '@shared/ui/calendar';
import { ChartSeries, ChartView } from '@shared/ui/chart';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { EmptyState } from '@shared/ui/empty-state';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { Logo } from '@shared/ui/logo';
import { Menu } from '@shared/ui/menu';
import { Modal } from '@shared/ui/modal';
import { PageHeader } from '@shared/ui/page-header';
import { Pagination } from '@shared/ui/pagination';
import { Rating, RatingInput } from '@shared/ui/rating';
import { SearchInput } from '@shared/ui/search-input';
import { SegmentOption, Segmented } from '@shared/ui/segmented';
import { Skeleton } from '@shared/ui/skeleton';
import { SlotPicker } from '@shared/ui/slot-picker';
import { Sparkline } from '@shared/ui/sparkline';
import { StatCard } from '@shared/ui/stat-card';
import { StatusBadge } from '@shared/ui/status-badge';
import { StepItem, Stepper } from '@shared/ui/stepper';
import { SuccessCheck } from '@shared/ui/success-check';
import { TabItem, TabPanel, Tabs } from '@shared/ui/tabs';
import { Tooltip } from '@shared/ui/tooltip';
import { addDays, dayKeyOf, periodOf, toISODate, todayISO } from '@shared/utils/dates';

/** Small deterministic hash so demo data looks random but never changes between visits. */
function noise(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

const SECTIONS = [
  { id: 'foundations', label: 'Foundations', icon: 'sparkles' },
  { id: 'forms', label: 'Forms', icon: 'pencil' },
  { id: 'navigation', label: 'Navigation', icon: 'route' },
  { id: 'scheduling', label: 'Scheduling', icon: 'calendar-days' },
  { id: 'data', label: 'Data display', icon: 'chart-line' },
  { id: 'feedback', label: 'Feedback', icon: 'bell' },
  { id: 'motion', label: 'Motion', icon: 'zap' },
] as const;

const PEOPLE = [
  'Aarav Sharma',
  'Priya Nair',
  'Rohan Mehta',
  'Ananya Iyer',
  'Kabir Singh',
  'Meera Joshi',
  'Ishaan Gupta',
  'Sana Qureshi',
  'Vikram Rao',
  'Neha Kapoor',
  'Arjun Reddy',
  'Diya Banerjee',
  'Farhan Ali',
  'Kavya Menon',
  'Siddharth Das',
  'Tara Pillai',
  'Yash Patel',
  'Zoya Khan',
  'Nikhil Verma',
  'Riya Sen',
  'Aditya Kulkarni',
  'Pooja Bhatt',
  'Manav Chawla',
];

/**
 * /kit: the living design-system reference. Every shared component in one place,
 * in both themes and both languages, so later phases reuse rather than reinvent.
 */
@Component({
  selector: 'me-kit-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    InrPipe,
    CountUp,
    Reveal,
    Accordion,
    AccordionItem,
    Avatar,
    Calendar,
    ChartView,
    DoctorPortrait,
    EmptyState,
    FieldError,
    Icon,
    Logo,
    Menu,
    Modal,
    PageHeader,
    Pagination,
    Rating,
    RatingInput,
    SearchInput,
    Segmented,
    Skeleton,
    SlotPicker,
    Sparkline,
    StatCard,
    StatusBadge,
    Stepper,
    SuccessCheck,
    Tabs,
    TabPanel,
    Tooltip,
  ],
  templateUrl: './kit-page.html',
  styleUrl: './kit-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KitPage {
  protected readonly settings = inject(SettingsService);
  protected readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  private readonly confirmer = inject(ConfirmService);
  private readonly confetti = inject(ConfettiService);

  protected readonly sections = SECTIONS;

  // ── Settings switches ───────────────────────────────────────
  protected readonly themeOptions: SegmentOption[] = [
    { value: 'light', label: 'Light', icon: 'sun' },
    { value: 'dark', label: 'Dark', icon: 'moon' },
    { value: 'system', label: 'System', icon: 'monitor' },
  ];
  protected readonly langOptions: SegmentOption[] = [
    { value: 'en', label: 'English' },
    { value: 'hi', label: 'हिन्दी' },
  ];
  protected readonly themePref = computed(() => this.settings.settings().theme);

  protected setTheme(value: string | null): void {
    if (value) this.settings.update({ theme: value as ThemePref });
  }

  protected setLang(value: string | null): void {
    if (value === 'en' || value === 'hi') this.i18n.setLang(value);
  }

  protected flipTheme(e: MouseEvent): void {
    this.settings.toggleTheme({ x: e.clientX, y: e.clientY });
  }

  // ── Foundations ─────────────────────────────────────────────
  protected readonly swatches = [
    { name: 'Primary', token: '--primary' },
    { name: 'Primary strong', token: '--primary-strong' },
    { name: 'Accent', token: '--accent' },
    { name: 'Success', token: '--success' },
    { name: 'Warning', token: '--warning' },
    { name: 'Danger', token: '--danger' },
    { name: 'Info', token: '--info' },
    { name: 'Text', token: '--text' },
    { name: 'Muted text', token: '--text-muted' },
    { name: 'Surface', token: '--surface' },
    { name: 'Background', token: '--bg' },
    { name: 'Border', token: '--border' },
  ];
  protected readonly tones: Tone[] = ['teal', 'green', 'blue', 'amber', 'red', 'purple', 'pink', 'navy'];
  protected readonly toneIcons: Record<Tone, string> = {
    teal: 'stethoscope',
    green: 'heart-pulse',
    blue: 'droplet',
    amber: 'sun',
    red: 'siren',
    purple: 'brain',
    pink: 'baby',
    navy: 'shield-check',
  };
  protected readonly chipChoice = signal('All');
  protected readonly chips = ['All', 'Cardiology', 'Dermatology', 'Paediatrics', 'Dentistry'];

  // ── Forms ───────────────────────────────────────────────────
  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2)] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
    phone: new FormControl('', { nonNullable: true, validators: [Validators.pattern(/^[6-9]\d{9}$/)] }),
    city: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    mode: new FormControl<string | null>('clinic'),
    notes: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(200)] }),
  });
  protected readonly modeOptions: SegmentOption[] = [
    { value: 'clinic', label: 'In clinic', icon: 'hospital' },
    { value: 'video', label: 'Video', icon: 'video' },
  ];
  protected readonly stars = signal(4);
  protected readonly query = signal('');
  protected readonly lastSearch = signal('');

  protected submitForm(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.toast.error('Please fix the highlighted fields', 'Nothing was saved.');
      return;
    }
    this.toast.success('Details saved', 'Saved in this browser only, as demo data.');
    this.form.reset({ mode: 'clinic' });
  }

  // ── Navigation ──────────────────────────────────────────────
  protected readonly tabItems: TabItem[] = [
    { id: 'upcoming', label: 'Upcoming', icon: 'calendar-clock', count: 3 },
    { id: 'past', label: 'Past', icon: 'history', count: 12 },
    { id: 'cancelled', label: 'Cancelled', icon: 'calendar-x', count: 1 },
    { id: 'drafts', label: 'Drafts', icon: 'file', disabled: true },
  ];
  protected readonly tab = signal<string | null>('upcoming');
  protected readonly steps: StepItem[] = [
    'Specialty',
    'Doctor',
    'Type',
    'Date',
    'Time',
    'Patient',
    'Details',
    'Review',
    'Payment',
    'Confirm',
    'Done',
  ].map((label, i) => ({ id: `s${i}`, label }));
  protected readonly step = signal(3);
  protected readonly people = PEOPLE;
  protected readonly page = signal(1);
  protected readonly pageSize = 5;
  protected readonly pageRows = computed(() => {
    const start = (this.page() - 1) * this.pageSize;
    return this.people.slice(start, start + this.pageSize);
  });
  protected readonly crumbs = [{ label: 'Home', link: '/' }, { label: 'UI kit', link: '/kit' }, { label: 'Navigation' }];

  protected menuAction(action: string): void {
    this.toast.info(`“${action}” chosen`, 'Menus close after a choice and return focus to their button.');
  }

  // ── Scheduling ──────────────────────────────────────────────
  protected readonly today = todayISO();
  protected readonly maxDate = addDays(this.today, 60);
  protected readonly date = signal<ISODate | null>(addDays(this.today, 1));
  protected readonly time = signal<string | null>(null);
  protected readonly availability: DayAvailability[] = Array.from({ length: 61 }, (_, i) => {
    const date = addDays(this.today, i);
    const working = dayKeyOf(date) !== 'sun';
    const free = working ? Math.floor(noise(i + 7) * 13) : 0;
    return { date, working, free };
  });

  protected readonly slots = computed<Slot[]>(() => {
    const date = this.date();
    if (!date) return [];
    const info = this.availability.find((d) => d.date === date);
    if (!info?.working) return [];
    const now = new Date();
    const nowMin = date === toISODate(now) ? now.getHours() * 60 + now.getMinutes() : -1;
    const seed = Number(date.replaceAll('-', ''));
    const list: Slot[] = [];
    for (let m = 9 * 60; m <= 20 * 60; m += 30) {
      if (m >= 13 * 60 && m < 14 * 60) continue;
      const time = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      const past = m <= nowMin;
      const booked = !past && noise(seed + m) > Math.min(0.92, 0.25 + info.free / 16);
      list.push({
        date,
        time,
        period: periodOf(time),
        available: !past && !booked,
        reason: past ? 'past' : booked ? 'booked' : undefined,
      });
    }
    return list;
  });

  protected onDate(): void {
    this.time.set(null);
  }

  protected pickedSlot(slot: Slot): void {
    this.toast.success('Time held', `${slot.date} at ${slot.time}. Demo only, nothing is booked.`);
  }

  protected nextOpenDay(): void {
    const from = this.date() ?? this.today;
    const next = this.availability.find((d) => d.date > from && d.working && d.free > 0);
    if (next) {
      this.date.set(next.date);
      this.time.set(null);
    }
  }

  // ── Data display ────────────────────────────────────────────
  protected readonly months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  protected readonly visitSeries: ChartSeries[] = [
    { label: 'In clinic', data: [820, 860, 910, 880, 940, 990, 1010, 1060, 1040, 1110, 1150, 1190] },
    { label: 'Video', data: [140, 160, 190, 230, 260, 300, 330, 350, 390, 420, 470, 510] },
  ];
  protected readonly specialtyLabels = ['General physician', 'Paediatrics', 'Dermatology', 'Cardiology', 'Orthopaedics', 'Dentistry'];
  protected readonly revenueSeries: ChartSeries[] = [
    { label: 'Fees collected', data: [182000, 141500, 118200, 96400, 88100, 61300] },
  ];
  protected readonly weekLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  protected readonly weekSeries: ChartSeries[] = [{ label: 'Bookings', data: [42, 51, 47, 58, 63, 71, 18] }];
  protected readonly statuses = [
    'pending',
    'confirmed',
    'in-progress',
    'completed',
    'cancelled',
    'rejected',
    'no-show',
    'paid',
    'refunded',
    'pay-later',
    'failed',
  ];
  protected readonly portraits: { name: string; gender: 'male' | 'female'; seed: PortraitSeed }[] = [
    {
      name: 'Dr. Ananya Rao',
      gender: 'female',
      seed: { skin: 3, hair: 'bun', hairColor: 'black', facialHair: 'none', glasses: true, bindi: true, bg: 'teal' },
    },
    {
      name: 'Dr. Vikram Sethi',
      gender: 'male',
      seed: { skin: 4, hair: 'side-part', hairColor: 'grey', facialHair: 'beard', glasses: false, bg: 'blue' },
    },
    {
      name: 'Dr. Harpreet Gill',
      gender: 'male',
      seed: { skin: 2, hair: 'turban', hairColor: 'black', facialHair: 'beard', glasses: true, bg: 'amber' },
    },
    {
      name: 'Dr. Sara Siddiqui',
      gender: 'female',
      seed: { skin: 3, hair: 'hijab', hairColor: 'black', facialHair: 'none', glasses: false, bg: 'purple' },
    },
    {
      name: 'Dr. Kiran Bose',
      gender: 'female',
      seed: { skin: 5, hair: 'curly', hairColor: 'dark-brown', facialHair: 'none', glasses: false, bg: 'pink' },
    },
  ];

  // ── Feedback ────────────────────────────────────────────────
  protected readonly modalOpen = signal(false);
  protected readonly drawerOpen = signal(false);
  protected readonly successRun = signal(1);
  protected readonly loadingDemo = signal(true);

  protected showToast(kind: 'success' | 'error' | 'info' | 'warning'): void {
    const text = {
      success: ['Appointment booked', 'Dr. Ananya Rao · Tomorrow, 10:30 AM'],
      error: ['Payment failed', 'Simulated failure, no money was moved.'],
      info: ['Reminder set', 'Shown inside MediEase only; no SMS or email is sent.'],
      warning: ['Slot almost full', 'Only 2 times left for this day.'],
    }[kind];
    this.toast[kind](text[0], text[1]);
  }

  protected undoToast(): void {
    this.toast.show({
      kind: 'info',
      title: 'Reminder deleted',
      action: { label: 'Undo', run: () => this.toast.success('Reminder restored') },
      duration: 7000,
    });
  }

  protected async confirmDemo(): Promise<void> {
    const ok = await this.confirmer.confirm({
      title: 'Cancel this appointment?',
      message: 'Dr. Vikram Sethi · Fri, 11:00 AM. The slot is released for other patients.',
      confirmText: 'Yes, cancel',
      cancelText: 'Keep it',
      tone: 'danger',
      icon: 'calendar-x',
    });
    if (ok) this.toast.success('Appointment cancelled', 'Refund shown as simulated.');
    else this.toast.info('Kept your appointment');
  }

  protected async promptDemo(): Promise<void> {
    const reason = await this.confirmer.prompt({
      title: 'Why are you cancelling?',
      message: 'This helps the clinic plan better. Your doctor sees it.',
      label: 'Reason',
      placeholder: 'Type a short reason',
      choices: ['Feeling better', 'Schedule clash', 'Booked by mistake', 'Found another doctor'],
      required: true,
      confirmText: 'Submit',
    });
    if (reason) this.toast.success('Reason saved', `“${reason}”`);
  }

  protected celebrate(e: MouseEvent): void {
    this.successRun.update((n) => n + 1);
    this.confetti.fromElement(e.currentTarget as Element, 80);
  }

  // ── Motion ──────────────────────────────────────────────────
  protected readonly animations = ['anim-pop', 'anim-bounce-in', 'anim-shake', 'anim-wiggle', 'anim-heartbeat', 'anim-fade-up', 'anim-scale-in'];
  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');
  protected readonly countValue = signal(1284);
  protected readonly revealCards = [
    { icon: 'calendar-check', tone: 'teal', title: 'Book in minutes', text: 'Pick a doctor, a day and a time.' },
    { icon: 'video', tone: 'blue', title: 'Video visits', text: 'Simulated consultation room.' },
    { icon: 'file-text', tone: 'purple', title: 'Records', text: 'Prescriptions and reports in one place.' },
    { icon: 'bell-ring', tone: 'amber', title: 'Reminders', text: 'Medicine and visit reminders in the app.' },
    { icon: 'users', tone: 'green', title: 'Family', text: 'Book for parents and children.' },
    { icon: 'bot', tone: 'pink', title: 'MediAssist', text: 'Help finding the right specialist.' },
  ] as const;

  protected play(cls: string): void {
    const el = this.stage()?.nativeElement;
    if (!el) return;
    el.classList.remove(...this.animations);
    void el.offsetWidth; // restart the animation
    el.classList.add(cls);
  }

  protected shuffleCount(): void {
    this.countValue.set(Math.round(200 + noise(Date.now() % 100000) * 9800));
  }
}
