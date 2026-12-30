"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";

export function PublicTools() {
  const tools = useQuery(api.tools.listPublicTools);
  if (tools === undefined) return <p className="muted">Loading tools…</p>;
  if (!tools.length) return <p className="muted">No tools are listed yet.</p>;

  return (
    <div className="grid">
      {tools.map((tool) => (
        <article className="card" key={tool._id}>
          <span className="pill">{tool.category}</span>
          <h3>{tool.name}</h3>
        </article>
      ))}
    </div>
  );
}
