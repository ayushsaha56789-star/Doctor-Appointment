import { inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ConfirmService } from '@core/confirm.service';
import { I18nService } from '@core/i18n/i18n.service';
import { BackendService } from '@core/api/backend.service';
import { ToastService } from '@core/toast.service';
import type { DoctorStatus, ID } from '@models';
import { type AdminDoctor, AdminService } from '@services/admin.service';
import { ApiError } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { UserService } from '@services/user.service';
import './admin-doctors.i18n';

export type DoctorAction = 'verify' | 'reject' | 'deactivate' | 'reactivate';

/**
 * Verify / reject / deactivate / reactivate a doctor with a confirm dialog,
 * a per-doctor busy flag and a toast. With the server, `changed` is called after
 * each change, with the doctor as the server now has them, and after a refusal
 * (which may mean the list is out of date) without one, so the page can read its
 * list again. Call in an injection context.
 */
export function injectDoctorActions(changed?: (doctor?: AdminDoctor) => void) {
  const doctors = inject(DoctorService);
  const users = inject(UserService);
  const admin = inject(AdminService);
  const backend = inject(BackendService);
  const confirm = inject(ConfirmService);
  const toast = inject(ToastService);
  const i18n = inject(I18nService);
  const router = inject(Router);
  const busy = signal<ReadonlySet<ID>>(new Set());

  const setBusy = (id: ID, on: boolean) =>
    busy.update((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const SPEC: Record<DoctorAction, { status: DoctorStatus; title: string; msg: string; ok: string; icon: string; danger: boolean }> = {
    verify: { status: 'active', title: 'adm.doc.verifyTitle', msg: 'adm.doc.verifyMsg', ok: 'adm.doc.verify', icon: 'badge-check', danger: false },
    reject: { status: 'inactive', title: 'adm.doc.rejectTitle', msg: 'adm.doc.rejectMsg', ok: 'adm.doc.reject', icon: 'user-x', danger: true },
    deactivate: { status: 'inactive', title: 'adm.doc.deactivateTitle', msg: 'adm.doc.deactivateMsg', ok: 'adm.doc.deactivate', icon: 'ban', danger: true },
    reactivate: { status: 'active', title: 'adm.doc.reactivateTitle', msg: 'adm.doc.reactivateMsg', ok: 'adm.doc.reactivate', icon: 'user-check', danger: false },
  };

  async function run(doctor: { id: ID; name: string }, action: DoctorAction): Promise<boolean> {
    if (busy().has(doctor.id)) return false;
    const spec = SPEC[action];
    const ok = await confirm.confirm({
      title: i18n.t(spec.title, { name: doctor.name }),
      message: i18n.t(spec.msg),
      confirmText: i18n.t(spec.ok),
      cancelText: i18n.t('common.cancel'),
      tone: spec.danger ? 'danger' : 'primary',
      icon: spec.icon,
    });
    if (!ok) return false;
    setBusy(doctor.id, true);
    let saved: AdminDoctor | undefined;
    try {
      if (backend.isApi()) saved = await admin.setDoctorStatus(doctor.id, spec.status);
      else {
        // As the server does: a doctor can't go live while their account is suspended.
        const account = users.byId(doctors.byId(doctor.id)?.userId);
        if (spec.status === 'active' && account && account.status !== 'active') {
          throw new ApiError('not-active', { en: 'Reactivate this doctor’s account first.', hi: 'पहले इस डॉक्टर का खाता फिर से चालू करें।' });
        }
        await doctors.setStatus(doctor.id, spec.status);
      }
      const name = doctor.name;
      if (spec.status === 'active') {
        toast.success(i18n.t(action === 'verify' ? 'adm.doc.verified' : 'adm.doc.reactivated', { name }), i18n.t('adm.doc.verifiedMsg'), {
          label: i18n.t('adm.doc.seeInSearch'),
          run: () => void router.navigate(['/doctors'], { queryParams: { q: name.replace(/^Dr\.?\s*/i, '') } }),
        });
      } else if (action === 'reject') {
        toast.info(i18n.t('adm.doc.rejected'), name);
      } else {
        toast.warning(i18n.t('adm.doc.deactivated', { name }), i18n.t('adm.doc.deactivatedMsg'));
      }
      return true;
    } catch (err) {
      toast.error(err instanceof ApiError ? i18n.l(err.text) : i18n.t('error.generic'));
      return false;
    } finally {
      setBusy(doctor.id, false);
      if (backend.isApi()) changed?.(saved);
    }
  }

  return { busy: busy.asReadonly(), run };
}
