"use client";

import { useState } from "react";
import { Bot, Sparkles } from "lucide-react";
import { Badge, Card, CardHeader } from "../_components/ui";

type RouteResponse = {
  industry: string;
  label: string;
  confidence: number;
  engine: string;
  qualificationFocus: string;
  knowledgeHit: { title: string; text: string } | null;
  error?: string;
};

const SAMPLES = [
  "Mujhe 3BHK flat dekhna hai budget 80 lakh hai",
  "Dubai family tour package aur visa chahiye",
  "Doctor ka appointment book karna hai kal subah",
  "AC cooling nahi kar raha technician bhej dijiye",
  "Office generator ka AMC inspection schedule karna hai",
  "Business ke liye Google Ads aur SEO leads chahiye",
];

/** Live Multi-Agent Intent Router tester inside /app/agents. */
export function AgentRouterTest() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<RouteResponse | null>(null);

  async function run(q: string) {
    const query = q.trim();
    if (query.length < 2) return;
    setBusy(true);
    try {
      const r = await fetch("/api/agents/route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: query }),
      });
      setRes((await r.json()) as RouteResponse);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Multi-Agent Intent Router"
        sub="Test how incoming Hindi or English caller queries automatically route to the right trained agent"
        icon={Sparkles}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(text);
        }}
        className="flex flex-wrap gap-2"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type any customer request (e.g. Mujhe 3BHK flat chahiye…)"
          className="input flex-1 min-w-[220px]"
        />
        <button type="submit" disabled={busy} className="btn">
          {busy ? "Routing…" : "Route to Agent"}
        </button>
      </form>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {SAMPLES.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setText(s);
              void run(s);
            }}
            className="rounded-full bg-blue-50/80 px-3 py-1 text-xs font-semibold text-ink-2 ring-1 ring-blue-100 transition-colors hover:bg-blue-100 cursor-pointer"
          >
            {s}
          </button>
        ))}
      </div>

      {res && !res.error && (
        <div className="soft mt-4 rounded-2xl p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 font-extrabold text-ink">
              <Bot size={16} className="text-primary" /> Selected Agent: {res.label}
            </span>
            <div className="flex items-center gap-2">
              <Badge tone="blue">{Math.round(res.confidence * 100)}% confidence</Badge>
              <Badge tone="green">{res.engine === "python-ml" ? "Python ML" : "Built-in Router"}</Badge>
            </div>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-ink-2">
            <b>Agent Focus:</b> {res.qualificationFocus}
          </p>
          {res.knowledgeHit && (
            <p className="mt-2 rounded-xl bg-white px-3 py-2 text-xs text-muted ring-1 ring-blue-100">
              <b>Knowledge ({res.knowledgeHit.title}):</b> {res.knowledgeHit.text}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
