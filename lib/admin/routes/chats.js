"use strict";

/**
 * Chat routes (admin-http-api.md section 2.9): the known-chat picker and the chats where the bot is disabled.
 *
 *   GET    /admin/api/chats?kind&q&page&pageSize&selectable   CHAT-1  { items, page, pageSize, total }
 *   GET    /admin/api/chats/disabled                          CHAT-2  { items: [{ jid, kind, name, since }] }
 *   DELETE /admin/api/chats/disabled/:jid                     CHAT-3  { enabled: true }, audit chat.enable, 404 when not disabled
 *   POST   /admin/api/chats/resolve                           CHAT-4  typed numbers -> known chats, audit chat.add
 *
 * CHAT-1 is backed by `known_chats` and is the source of broadcast destinations. A typed phone number becomes a
 * destination only through CHAT-4, which checks it on WhatsApp and writes the row first (FR-046). The logic is
 * lib/admin/services/groups.js.
 */

/** A chat JID the bot may be disabled in: a group, a phone-number chat or a LID chat */
const CHAT_JID = /^\d{5,20}(?:-\d{1,20})?@(?:g\.us|s\.whatsapp\.net|lid)$/;

function register({ router, deps }) {
  const { groupsServiceOf } = require("../services/groups");
  const groups = () => groupsServiceOf(deps);

  router.route({
    method: "GET",
    path: "/admin/api/chats",
    auth: "session",
    query: {
      kind: { type: "string", enum: ["private", "group"] },
      q: { type: "string", maxLength: 100 },
      page: { type: "string", pattern: /^\d{1,6}$/ },
      pageSize: { type: "string", pattern: /^\d{1,4}$/ },
      selectable: { type: "string", enum: ["0", "1"] },
    },
    handler: (ctx) => groups().listChats(ctx.query),
  });

  router.route({
    method: "GET",
    path: "/admin/api/chats/disabled",
    auth: "session",
    handler: () => groups().listDisabledChats(),
  });

  router.route({
    method: "DELETE",
    path: "/admin/api/chats/disabled/:jid",
    auth: "session",
    params: { jid: CHAT_JID },
    handler: async (ctx) => {
      const result = await groups().enableChat(ctx.params.jid);
      await ctx.audit("chat.enable", ctx.params.jid, "ok");
      return result;
    },
  });

  router.route({
    method: "POST",
    path: "/admin/api/chats/resolve",
    auth: "session",
    bodyLimit: 16 * 1024,
    schema: {
      numbers: {
        type: "array",
        required: true,
        min: 1,
        max: 200,
        items: { type: "string", trim: true, minLength: 1, maxLength: 40 },
      },
    },
    handler: async (ctx) => {
      const result = await groups().resolveNumbers(ctx.body);
      await ctx.audit("chat.add", "numbers", "ok", { added: result.items.length, refused: result.refused.length });
      return result;
    },
  });
}

module.exports = { register };
