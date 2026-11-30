"use client";

import { useState } from "react";
import { formatOdds } from "@/lib/math/format";
import { lagosDayLabel, lagosTime } from "@/lib/data/time";
import { CONVERT_BOOKS, normalizeCode, type ConvertTarget } from "@/lib/convert/betloy";
import type { DecodedLeg } from "@/lib/sportybet/decode";

type Converted = {
  ok: boolean;
  error?: string | null;
  legs?: DecodedLeg[];
  code?: string | null;
  shareUrl?: string | null;
  creditsRemaining?: number | null;
};

export function ConverterView() {
  const [code, setCode] = useState("");
  const [to, setTo] = useState<ConvertTarget>("betking");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<Converted | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const book = CONVERT_BOOKS.find((item) => item.key === to) ?? CONVERT_BOOKS[0];
  const legs = result?.legs ?? [];

  async function convert() {
    const clean = normalizeCode(code);
    setNote(null);
    setResult(null);
    if (!clean) {
      setResult({ ok: false, error: "That doesn't look like a SportyBet code. Codes are letters and numbers, like 58CFLYL." });
      return;
    }
    setPending(true);
    try {
      const response = await fetch("/api/convert", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: clean, to }),
      });
      const body = ((await response.json().catch(() => null)) as Converted | null) ?? { ok: false, error: "The converter didn't answer." };
      setResult(body);
    } catch {
      setResult({ ok: false, error: "The converter didn't answer." });
    } finally {
      setPending(false);
    }
  }

  async function copy(value: string) {
    await navigator.clipboard.writeText(value);
    setNote("Code copied.");
  }

  return (
    <div className="stack page convert-page">
      <section>
        <div className="title-block">
          <h1>Convert</h1>
          <p className="sub">Paste a SportyBet code, pick the book you play on, and get the same slip as a code there.</p>
        </div>
      </section>

      <section>
        <div className="card pad">
          <div className="field">
            <label htmlFor="sporty-code">SportyBet code</label>
            <div className="input">
              <input
                id="sporty-code"
                value={code}
                maxLength={12}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                placeholder="e.g. 58CFLYL"
                onChange={(event) => setCode(event.target.value)}
              />
            </div>
          </div>
          <div className="field">
            <label>Convert to</label>
            <div className="chips" aria-label="Target book">
              {CONVERT_BOOKS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={to === item.key ? "chip on" : "chip"}
                  aria-pressed={to === item.key}
                  onClick={() => {
                    setTo(item.key);
                    setResult(null);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <button type="button" className="btn" disabled={pending} onClick={convert}>
            {pending ? "Converting…" : "Convert"}
          </button>
          <p className="note">
            Your SportyBet slip is read here first, so a bad code never spends a conversion. Each successful conversion
            uses one of the ten free credits a month.
          </p>
        </div>
      </section>

      {result?.error ? (
        <div className="warn a">
          <div>
            <b>{result.code ? "Code made, but check it" : "No new code"}</b>
            {result.error}
          </div>
        </div>
      ) : null}

      {result?.code ? (
        <section>
          <div className="card pad">
            <span className="meta">{book.label} code</span>
            <div className="code-line">{result.code}</div>
            <div className="pair">
              <button type="button" className="btn" onClick={() => copy(result.code ?? "")}>
                Copy
              </button>
              {result.shareUrl ? (
                <a className="btn q wrap" href={result.shareUrl} target="_blank" rel="noreferrer">
                  Open in {book.label}
                </a>
              ) : null}
            </div>
            {note ? <p className="note">{note}</p> : null}
            <p className="note">
              {result.creditsRemaining !== null && result.creditsRemaining !== undefined
                ? `${result.creditsRemaining} conversions left this month. `
                : ""}
              Odds move. Check the slip in {book.label} before you stake anything.
            </p>
          </div>
        </section>
      ) : null}

      {legs.length > 0 ? (
        <section>
          <div className="card">
            {legs.map((leg, index) => (
              <div className="row leg" key={`${index}-${leg.home}-${leg.away}-${leg.market}-${leg.pick}`}>
                <span className="leg-no mono dim">{index + 1}</span>
                <div className="grow">
                  <b>
                    {leg.home} v {leg.away}
                  </b>
                  <div className="meta">
                    {leg.kickoff ? `${lagosDayLabel(leg.kickoff)} ${lagosTime(leg.kickoff)} · ` : ""}
                    {leg.market}
                    {leg.pick ? ` · ${leg.pick}` : ""}
                  </div>
                  <div className="nums">
                    <div>
                      <small>SportyBet odds</small>
                      <b>{leg.odds ? formatOdds(leg.odds) : "—"}</b>
                    </div>
                    {leg.competition ? (
                      <div>
                        <small>League</small>
                        <b>{leg.competition}</b>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <p className="note">
            {legs.length} {legs.length === 1 ? "leg" : "legs"} read from the code. Rebuilt prices on {book.label} can
            differ, and a leg that book does not list will not be on the new code.
          </p>
        </section>
      ) : null}
    </div>
  );
}
