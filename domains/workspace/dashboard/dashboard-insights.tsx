"use client";

interface DashboardInsightsProps {
  labels: {
    insightsTitle: string;
    insightsDescription: string;
    activityTitle: string;
    activityItems: string[];
    agendaTitle: string;
    agendaItems: Array<{
      title: string;
      time: string;
      accent: string;
    }>;
    capacityTitle: string;
    capacityValue: string;
    capacityCaption: string;
    focusTitle: string;
    focusValue: string;
    focusCaption: string;
  };
}

export default function DashboardInsights({ labels }: DashboardInsightsProps) {
  return (
    <aside data-testid="dashboard-insights-root" className="gerit-animate-enter flex flex-col gap-4">
      <section className="rounded-[28px] border border-border bg-card p-5 shadow-none">
        <p className="text-xs font-semibold uppercase tracking-gerit-overline text-info">
          {labels.insightsTitle}
        </p>
        <h2 className="mt-3 text-xl font-semibold text-foreground">
          {labels.insightsDescription}
        </h2>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
          <div className="rounded-2xl bg-secondary px-4 py-4 text-secondary-foreground">
            <p className="text-sm text-muted-foreground">{labels.capacityTitle}</p>
            <strong className="mt-2 block text-3xl">{labels.capacityValue}</strong>
            <p className="mt-2 text-sm text-muted-foreground">{labels.capacityCaption}</p>
          </div>

          <div className="rounded-2xl border border-border bg-muted px-4 py-4">
            <p className="text-sm text-muted-foreground">{labels.focusTitle}</p>
            <strong className="mt-2 block text-3xl text-foreground">
              {labels.focusValue}
            </strong>
            <p className="mt-2 text-sm text-muted-foreground">{labels.focusCaption}</p>
          </div>
        </div>
      </section>

      <section className="rounded-[28px] border border-border bg-card p-5 shadow-none">
        <h3 className="text-sm font-semibold uppercase tracking-gerit-insight-heading text-muted-foreground">
          {labels.activityTitle}
        </h3>
        <ul className="mt-4 space-y-3">
          {labels.activityItems.map((item) => (
            <li
              key={item}
              className="rounded-2xl border border-border px-4 py-3 text-sm text-muted-foreground"
            >
              {item}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-[28px] border border-border bg-card p-5 shadow-none">
        <h3 className="text-sm font-semibold uppercase tracking-gerit-insight-heading text-muted-foreground">
          {labels.agendaTitle}
        </h3>
        <ul className="mt-4 space-y-3">
          {labels.agendaItems.map((item) => (
            <li
              key={`${item.title}-${item.time}`}
              className="flex items-start gap-3 rounded-2xl border border-border px-4 py-3"
            >
              <span className={`mt-1 h-2.5 w-2.5 rounded-full ${item.accent}`} aria-hidden="true" />
              <div>
                <p className="font-medium text-foreground">{item.title}</p>
                <p className="text-sm text-muted-foreground">{item.time}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
