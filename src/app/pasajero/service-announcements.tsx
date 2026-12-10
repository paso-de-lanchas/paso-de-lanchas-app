import { ChevronDown } from "lucide-react";

import type { PassengerNoticesResult } from "@/application/announcements/list-passenger-notices";
import {
  AnnouncementIllustration,
  SuspensionIllustration,
} from "@/components/announcements/announcement-illustration";

/** Avisos que se ven sin abrir la lista; las suspensiones siempre se ven todas. */
const VISIBLE_ANNOUNCEMENTS = 2;

type Announcement = PassengerNoticesResult["announcements"][number];

interface ServiceAnnouncementsProps {
  notices: PassengerNoticesResult;
}

export function ServiceAnnouncements({ notices }: ServiceAnnouncementsProps) {
  if (notices.suspensions.length === 0 && notices.announcements.length === 0) {
    return null;
  }

  const visible = notices.announcements.slice(0, VISIBLE_ANNOUNCEMENTS);
  const hidden = notices.announcements.slice(VISIBLE_ANNOUNCEMENTS);

  return (
    <section aria-labelledby="service-announcements-heading" className="space-y-3">
      <h2
        id="service-announcements-heading"
        className="font-heading text-ink text-base font-bold tracking-[-0.01em]"
      >
        Avisos del servicio
      </h2>

      {notices.suspensions.map((suspension) => (
        <article
          key={suspension.id}
          role="alert"
          className="notice-attention-danger border-danger-ink/25 bg-danger-bg text-danger-ink flex items-center justify-between gap-3 rounded-2xl border p-4 shadow-[0_1px_2px_rgb(15_36_51/0.05)]"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="bg-danger-ink rounded-md px-2 py-0.5 text-[11px] font-bold text-white">
                Servicio suspendido
              </span>
              <span className="text-xs font-bold">Muelle {suspension.dockName}</span>
            </div>
            <p className="mt-1.5 text-sm leading-snug font-bold">{suspension.reason}</p>
            {suspension.untilLabel ? (
              <p className="text-danger-ink/85 mt-1 text-xs">Hasta: {suspension.untilLabel}</p>
            ) : null}
          </div>
          <SuspensionIllustration className="size-14 shrink-0 sm:size-16" />
        </article>
      ))}

      {visible.map((announcement) => (
        <AnnouncementCard key={announcement.id} announcement={announcement} />
      ))}

      {hidden.length > 0 ? (
        <details className="group space-y-3">
          <summary className="text-brand-accent decoration-brand-accent/40 hover:decoration-brand-accent focus-visible:ring-brand-accent/40 inline-flex min-h-11 cursor-pointer touch-manipulation list-none items-center gap-1.5 rounded font-bold underline underline-offset-4 outline-none focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">
              Ver {hidden.length} {hidden.length === 1 ? "aviso más" : "avisos más"}
            </span>
            <span className="hidden group-open:inline">Ver menos avisos</span>
            <ChevronDown
              aria-hidden="true"
              className="size-4 transition-transform duration-200 ease-[var(--ease-snappy)] group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <div className="space-y-3">
            {hidden.map((announcement) => (
              <AnnouncementCard key={announcement.id} announcement={announcement} />
            ))}
          </div>
        </details>
      ) : null}
    </section>
  );
}

function AnnouncementCard({ announcement }: { announcement: Announcement }) {
  return (
    <article className="notice-attention-warning border-warning-ink/25 bg-warning-bg text-warning-ink flex items-center justify-between gap-3 rounded-2xl border p-4 shadow-[0_1px_2px_rgb(15_36_51/0.05)]">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="bg-warning-ink/15 text-warning-ink rounded-md px-2 py-0.5 text-[11px] font-bold">
            {announcement.scopeLabel}
          </span>
          {announcement.validUntilLabel ? (
            <span className="text-warning-ink/85 text-[11px] font-medium">
              Vigente hasta: {announcement.validUntilLabel}
            </span>
          ) : null}
        </div>
        <p className="font-heading mt-1.5 text-[15px] leading-snug font-bold">
          {announcement.title}
        </p>
        <p className="mt-1 text-xs leading-relaxed">{announcement.message}</p>
      </div>
      <AnnouncementIllustration icon={announcement.icon} className="size-15 shrink-0 sm:size-17" />
    </article>
  );
}
