
"use client";

import { useEffect, useState } from "react";

type Attempt = {
  id: string;
  attemptNumber: number;
  workerId: string;
  startedAt: string;
  finishedAt: string | null;
  result: string | null;
  error: string | null;
};

type WebhookEvent = {
  id: string;
  eventId: string;
  payload: {
    orderId?: string;
  };
  status: string;
  totalAttempts: number;
  maxAttempts: number;
  lastError: string | null;
  attempts: Attempt[];
};

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";

export default function Home() {
  const [events, setEvents] = useState<WebhookEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  async function loadEvents() {
    try {
      const response = await fetch(`${API}/webhooks`);
      if (!response.ok) throw new Error("Unable to load events");
      setEvents(await response.json());
    } catch {
      setMessage("Could not connect to the backend. Check that the API is running.");
    } finally {
      setLoading(false);
    }
  }

  async function retryEvent(eventId: string) {
    try {
      const response = await fetch(
        `${API}/webhooks/${encodeURIComponent(eventId)}/retry`,
        { method: "POST" }
      );

      if (!response.ok) throw new Error("Retry request failed");

      setMessage(`Retry queued for ${eventId}`);
      await loadEvents();
    } catch {
      setMessage(`Could not retry ${eventId}`);
    }
  }

  useEffect(() => {
    void loadEvents();
    const timer = setInterval(() => void loadEvents(), 5000);
    return () => clearInterval(timer);
  }, []);

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">Webhook Operations</h1>
            <p className="mt-1 text-slate-600">
              Monitor webhook events, retries and worker attempts.
            </p>
          </div>
          <button
            onClick={() => void loadEvents()}
            className="rounded-lg bg-slate-900 px-4 py-2 text-white"
          >
            Refresh
          </button>
        </div>

        {message && (
          <p className="mb-4 rounded-lg bg-white p-3 text-sm">{message}</p>
        )}

        {loading ? (
          <p>Loading events...</p>
        ) : events.length === 0 ? (
          <p className="rounded-lg bg-white p-6">No webhook events found.</p>
        ) : (
          <div className="space-y-4">
            {events.map((event) => (
              <section
                key={event.id}
                className="rounded-xl bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-semibold">{event.eventId}</h2>
                    <p className="text-sm text-slate-500">
                      Order: {event.payload?.orderId || "N/A"}
                    </p>
                  </div>

                  <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium">
                    {event.status}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
                  <div>
                    <p className="text-slate-500">Total attempts</p>
                    <p className="font-semibold">
                      {event.totalAttempts} / {event.maxAttempts}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Attempt history</p>
                    <p className="font-semibold">{event.attempts.length}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Last error</p>
                    <p className="break-words font-semibold">
                      {event.lastError || "None"}
                    </p>
                  </div>
                  <div className="flex items-end">
                    {event.status === "FAILED" && (
                      <button
                        onClick={() => void retryEvent(event.eventId)}
                        className="rounded-lg bg-blue-600 px-3 py-2 text-white"
                      >
                        Retry event
                      </button>
                    )}
                  </div>
                </div>

                {event.attempts.length > 0 && (
                  <div className="mt-5 overflow-x-auto">
                    <h3 className="mb-2 font-semibold">Attempt history</h3>
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b text-slate-500">
                          <th className="p-2">Attempt</th>
                          <th className="p-2">Worker</th>
                          <th className="p-2">Result</th>
                          <th className="p-2">Error</th>
                        </tr>
                      </thead>
                      <tbody>
                        {event.attempts.map((attempt) => (
                          <tr key={attempt.id} className="border-b">
                            <td className="p-2">{attempt.attemptNumber}</td>
                            <td className="p-2">{attempt.workerId.slice(0, 8)}</td>
                            <td className="p-2">{attempt.result || "Running"}</td>
                            <td className="p-2">{attempt.error || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
