"use client";

import { useMutation, useQuery } from "convex/react";
import { FormEvent, useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

const categories = ["power tools", "garden", "kitchen", "camping", "other"];
const tabs = ["Browse", "List a tool", "My listings", "My requests", "Incoming requests", "Admin"] as const;

type Tab = (typeof tabs)[number];

export function Dashboard() {
  const [tab, setTab] = useState<Tab>("Browse");
  const me = useQuery(api.users.me);
  const ensureUser = useMutation(api.users.ensureUser);

  useEffect(() => {
    void ensureUser().catch(() => undefined);
  }, [ensureUser]);

  return (
    <>
      <section className="hero" style={{ paddingTop: 0 }}>
        <h1>Borrow what you need. Lend what you don't.</h1>
        <p>Track loans, requests, and automated reminders from one neighborhood board.</p>
      </section>
      <nav className="dashboard-nav" aria-label="Dashboard sections">
        {tabs.map((item) => {
          if (item === "Admin" && me?.role !== "admin") return null;
          return (
            <button key={item} className={tab === item ? "active" : ""} onClick={() => setTab(item)}>
              {item}
            </button>
          );
        })}
      </nav>
      {tab === "Browse" && <Catalog />}
      {tab === "List a tool" && <ToolForm />}
      {tab === "My listings" && <MyListings />}
      {tab === "My requests" && <MyRequests />}
      {tab === "Incoming requests" && <IncomingRequests />}
      {tab === "Admin" && me?.role === "admin" && <AdminLoans />}
    </>
  );
}

function ErrorNote({ error }: { error: string | null }) {
  return error ? <p className="error">{error}</p> : null;
}

function Catalog() {
  const [category, setCategory] = useState("all");
  const me = useQuery(api.users.me);
  const tools = useQuery(api.tools.listCatalog, { category, today: new Date().toISOString().slice(0, 10) });

  return (
    <section className="section">
      <div className="section-title">
        <h2>All tools</h2>
        <label style={{ minWidth: 210 }}>
          Filter by category
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="all">All categories</option>
            {categories.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
        </label>
      </div>
      {tools === undefined ? (
        <p className="muted">Loading tools…</p>
      ) : tools.length === 0 ? (
        <p className="muted">No tools match this filter.</p>
      ) : (
        <div className="grid">
          {tools.map((tool) => (
            <ToolCard key={tool._id} tool={tool} isAdmin={me?.role === "admin"} />
          ))}
        </div>
      )}
    </section>
  );
}

function ToolCard({ tool, isAdmin = false }: { tool: any; isAdmin?: boolean }) {
  const request = useMutation(api.tools.createBorrowRequest);
  const removeTool = useMutation(api.tools.removeTool);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit() {
    setPending(true);
    setError(null);
    try {
      await request({ toolId: tool._id, startDate, endDate });
      setStartDate("");
      setEndDate("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the request");
    } finally {
      setPending(false);
    }
  }

  return (
    <article className="card">
      <div className="actions" style={{ justifyContent: "space-between" }}>
        <span className="pill">{tool.category}</span>
        <span className={`pill ${tool.availability}`}>{tool.availability}</span>
      </div>
      <h3>{tool.name}</h3>
      <p className="muted small">{tool.condition} · {tool.description}</p>
      <div className="form">
        <div className="form-row">
          <label>
            Start
            <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
          </label>
          <label>
            End
            <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
          </label>
        </div>
        <div className="actions">
          <button disabled={pending || !startDate || !endDate || tool.availability === "booked"} onClick={submit}>
            Request to borrow
          </button>
          {isAdmin && <button className="danger" onClick={() => void removeTool({ toolId: tool._id })}>Admin remove</button>}
        </div>
        <ErrorNote error={error} />
      </div>
    </article>
  );
}

function ToolForm({ tool, onDone }: { tool?: any; onDone?: () => void }) {
  const createTool = useMutation(api.tools.createTool);
  const updateTool = useMutation(api.tools.updateTool);
  const [name, setName] = useState(tool?.name ?? "");
  const [category, setCategory] = useState(tool?.category ?? categories[0]);
  const [condition, setCondition] = useState(tool?.condition ?? "");
  const [description, setDescription] = useState(tool?.description ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const values = { name, category, condition, description };
      if (tool) await updateTool({ toolId: tool._id, ...values });
      else await createTool(values);
      if (!tool) {
        setName("");
        setCondition("");
        setDescription("");
      }
      onDone?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the listing");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="section" style={{ maxWidth: 720 }}>
      <div className="section-title">
        <h2>{tool ? "Edit listing" : "List a tool"}</h2>
      </div>
      <form className="card form" onSubmit={submit}>
        <label>
          Tool name
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required />
        </label>
        <div className="form-row">
          <label>
            Category
            <select value={category} onChange={(event) => setCategory(event.target.value)}>
              {categories.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </label>
          <label>
            Condition
            <input value={condition} onChange={(event) => setCondition(event.target.value)} maxLength={120} required />
          </label>
        </div>
        <label>
          Short description
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} required />
        </label>
        <div className="actions">
          <button disabled={pending}>{pending ? "Saving…" : tool ? "Save changes" : "List tool"}</button>
          {onDone && <button type="button" className="secondary" onClick={onDone}>Cancel</button>}
        </div>
        <ErrorNote error={error} />
      </form>
    </section>
  );
}

function MyListings() {
  const tools = useQuery(api.tools.listMine);
  const removeTool = useMutation(api.tools.removeTool);
  const [editing, setEditing] = useState<any | null>(null);

  if (editing) return <ToolForm tool={editing} onDone={() => setEditing(null)} />;
  if (tools === undefined) return <p className="muted">Loading listings…</p>;
  if (!tools.length) return <p className="muted">You have not listed a tool yet.</p>;

  return (
    <section className="section">
      <div className="section-title"><h2>My listings</h2></div>
      <div className="grid">
        {tools.map((tool) => (
          <article className="card" key={tool._id}>
            <span className="pill">{tool.status}</span>
            <h3>{tool.name}</h3>
            <p className="muted small">{tool.category} · {tool.condition}</p>
            <p>{tool.description}</p>
            <div className="actions">
              {tool.status === "active" && (
                <>
                  <button className="secondary" onClick={() => setEditing(tool)}>Edit</button>
                  <button className="danger" onClick={() => void removeTool({ toolId: tool._id })}>Delete</button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function StatusPill({ status }: { status: string }) {
  return <span className={`pill ${status}`}>{status}</span>;
}

function RequestCard({ request, incoming }: { request: any; incoming?: boolean }) {
  const respond = useMutation(api.tools.respondToRequest);
  const markReturned = useMutation(api.tools.markReturned);
  const events = useQuery(api.requests.automationForRequest, { requestId: request._id });

  return (
    <article className="card">
      <div className="actions" style={{ justifyContent: "space-between" }}>
        <StatusPill status={request.status} />
        <span className="muted small">{request.startDate} → {request.endDate}</span>
      </div>
      <h3>{request.tool?.name ?? "Tool"}</h3>
      <p className="muted small">{request.tool?.category} · {request.tool?.condition}</p>
      {incoming && request.status === "pending" && (
        <div className="actions">
          <button onClick={() => void respond({ requestId: request._id, decision: "approved" })}>Approve</button>
          <button className="danger" onClick={() => void respond({ requestId: request._id, decision: "declined" })}>Decline</button>
        </div>
      )}
      {request.status === "approved" && (
        <button className="secondary" onClick={() => void markReturned({ requestId: request._id })}>Mark as returned</button>
      )}
      <div className="small muted" style={{ marginTop: "0.8rem" }}>
        <strong>Automation activity</strong>
        {events?.length ? (
          <ul>
            {events.map((event: any) => (
              <li key={event._id}>{event.kind} · {new Date(event.createdAt).toLocaleString()}</li>
            ))}
          </ul>
        ) : (
          <div>No automation events yet.</div>
        )}
      </div>
    </article>
  );
}

function MyRequests() {
  const requests = useQuery(api.requests.myRequests);
  if (requests === undefined) return <p className="muted">Loading requests…</p>;
  if (!requests.length) return <p className="muted">You have not requested any tools yet.</p>;
  return (
    <section className="section">
      <div className="section-title"><h2>My requests</h2></div>
      <div className="grid">{requests.map((request) => <RequestCard key={request._id} request={request} />)}</div>
    </section>
  );
}

function IncomingRequests() {
  const requests = useQuery(api.requests.incomingRequests);
  if (requests === undefined) return <p className="muted">Loading incoming requests…</p>;
  if (!requests.length) return <p className="muted">No one has requested your tools yet.</p>;
  return (
    <section className="section">
      <div className="section-title"><h2>Incoming requests</h2></div>
      <div className="grid">{requests.map((request) => <RequestCard key={request._id} request={request} incoming />)}</div>
    </section>
  );
}

function AdminLoans() {
  const loans = useQuery(api.requests.allLoans);
  const setTrustedLender = useMutation(api.users.setTrustedLender);
  if (loans === undefined) return <p className="muted">Loading loans…</p>;
  return (
    <section className="section">
      <div className="section-title"><h2>All loans</h2></div>
      {!loans.length ? (
        <p className="muted">No loans yet.</p>
      ) : (
        <div className="grid">
          {loans.map((loan) => (
            <div key={loan._id}>
              <RequestCard request={loan} />
              <button className="secondary" onClick={() => void setTrustedLender({ clerkId: loan.lenderClerkId, trusted: true })}>
                Mark lender as Trusted Lender
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
