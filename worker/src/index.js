// EmailBatcher Worker, stage 0 (intake probe).
// Receives mail diverted by a Google Workspace outbound rule and records its headers, to confirm that
// the envelope recipient is the staging address while the To: header still names the real recipient.
// No queueing, no sending yet.
export default {
  async email(message, env) {
    const h = message.headers;
    const keep = ["from", "to", "cc", "subject", "message-id", "date", "x-gm-original-to-header",
      "delivered-to", "x-original-to", "x-forwarded-to", "x-gm-message-state", "received"];
    const headers = {};
    for (const [k, v] of h) if (keep.includes(k.toLowerCase()) || k.toLowerCase().startsWith("x-gm")) {
      headers[k] = headers[k] ? [].concat(headers[k], v) : v;
    }
    await env.DB.prepare(
      `INSERT INTO inbound_probe (received_at, envelope_from, envelope_to, header_from, header_to, header_cc,
       subject, message_id, raw_size, headers_json) VALUES (?,?,?,?,?,?,?,?,?,?)`
    ).bind(new Date().toISOString(), message.from, message.to, h.get("from"), h.get("to"), h.get("cc"),
      h.get("subject"), h.get("message-id"), message.rawSize, JSON.stringify(headers)).run();
  },
  async fetch() {
    return new Response("emailbatcher worker: no HTTP API yet\n", { status: 404 });
  },
};
