import { useEffect, useRef, useState, type FormEvent } from "react";
import { HostedBotError, requestHostedHelp } from "./requestHostedHelp";
import type { useAccount } from "./useAccount";

const errors = {
  signedOut: "Sign in through Account to ask for hosted help.",
  rateLimited: "Try again in a minute.",
  unavailable: "Hosted help is temporarily unavailable.",
};

export function StudioHostedHelp({
  owner,
  session,
}: {
  owner?: string;
  session: ReturnType<typeof useAccount>["cloudSession"];
}) {
  const active = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [sources, setSources] = useState<
    Awaited<ReturnType<typeof requestHostedHelp>>
  >([]);
  useEffect(() => () => active.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!owner || active.current) return;
    const question = String(
      new FormData(event.currentTarget).get("question"),
    ).trim();
    if (!question) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setMessage("");
    setSources([]);
    try {
      const verified = await session();
      if (controller.signal.aborted) return;
      if (verified?.userId !== owner) throw new HostedBotError("signedOut");
      const results = await requestHostedHelp(
        question,
        verified.accessToken,
        controller.signal,
      );
      const current = await session();
      if (controller.signal.aborted) return;
      if (current?.userId !== owner) throw new HostedBotError("signedOut");
      if (current.epoch === verified.epoch) {
        setSources(results);
        if (!results.length) setMessage("No matching help section was found.");
      } else {
        setMessage("The account session changed. Submit your question again.");
      }
    } catch (error) {
      if (!controller.signal.aborted)
        setMessage(
          errors[error instanceof HostedBotError ? error.code : "unavailable"],
        );
    } finally {
      if (!controller.signal.aborted) setPending(false);
      active.current = null;
    }
  }

  return (
    <details>
      <summary>Ask about Studio</summary>
      {owner ? (
        <form onSubmit={(event) => void submit(event)}>
          <label>
            Product question
            <textarea name="question" rows={2} maxLength={500} required />
          </label>
          <button className="command-item" type="submit" disabled={pending}>
            {pending ? "Looking up help…" : "Find help"}
          </button>
          <p role="status">{message}</p>
          {sources.map((source) => (
            <article key={source.title}>
              <strong>{source.title}</strong>
              <p>{source.excerpt}</p>
              <small>{source.document}</small>
            </article>
          ))}
        </form>
      ) : (
        <p>{errors.signedOut}</p>
      )}
    </details>
  );
}
