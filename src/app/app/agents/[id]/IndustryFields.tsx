"use client";

import { useState } from "react";

type Option = { id: string; name: string };

/**
 * Industry template picker. "Custom service" agents describe their own role, goals and booking name, so any
 * business (a coaching institute, a gym, a salon …) gets an agent that fits. Other industries keep the
 * custom values hidden but saved, so switching back restores them.
 */
export function IndustryFields({
  industries, industry, customRole, customGoals, customBooking,
}: {
  industries: Option[];
  industry: string;
  customRole: string;
  customGoals: string;
  customBooking: string;
}) {
  const [value, setValue] = useState(industry);
  const custom = value === "custom";
  return (
    <>
      <label className="block">
        <span className="text-sm font-semibold">Industry template</span>
        <select name="industry" value={value} onChange={(e) => setValue(e.target.value)} className="input mt-1.5">
          {industries.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select>
        <span className="mt-1 block text-xs text-muted">Questions it asks, details it saves, safety rules</span>
      </label>
      {custom ? (
        <div className="grid gap-4 rounded-xl border border-line bg-subtle/40 p-4 sm:col-span-2 sm:grid-cols-2">
          <p className="text-sm text-ink-2 sm:col-span-2"><b className="text-ink">Custom service:</b> describe your business in your own words. The agent follows this on every call.</p>
          <label className="block sm:col-span-2">
            <span className="text-sm font-semibold">Who the agent is</span>
            <textarea name="customRole" rows={2} maxLength={600} defaultValue={customRole} className="input mt-1.5"
              placeholder="e.g. the admissions counsellor of a coaching institute who explains courses and books counselling sessions" />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Goals on every call (one per line)</span>
            <textarea name="customGoals" rows={4} maxLength={2000} defaultValue={customGoals} className="input mt-1.5"
              placeholder={"Understand what the caller wants\nExplain the right course\nCollect name, class and city\nBook a counselling session"} />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">What a booking is called</span>
            <input name="customBooking" maxLength={60} defaultValue={customBooking} className="input mt-1.5" placeholder="e.g. Counselling session, Demo class, Visit" />
            <span className="mt-1 block text-xs text-muted">Add the exact questions to ask in Question Builder.</span>
          </label>
        </div>
      ) : (
        <>
          <input type="hidden" name="customRole" value={customRole} />
          <input type="hidden" name="customGoals" value={customGoals} />
          <input type="hidden" name="customBooking" value={customBooking} />
        </>
      )}
    </>
  );
}
