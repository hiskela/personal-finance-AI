import React from 'react';

export const MetricSkeletonCard: React.FC = () => (
  <div
    className="animate-pulse rounded-xl border border-pace-border bg-pace-surface p-5"
    aria-hidden="true"
  >
    <div className="h-3.5 w-28 rounded bg-slate-200" />
    <div className="mt-4 h-7 w-24 rounded bg-slate-200" />
    <div className="mt-3 h-3 w-36 rounded bg-slate-100" />
  </div>
);
