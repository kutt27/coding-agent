import { Hono, type Context } from "hono";
import { isValidSlackRequest } from "@slack/bolt";
import { env } from "../../config/env.js";
import { getMappingBySlackUser } from "../../db/queries/mappings.js";
import { getProfile } from "../../db/queries/profiles.js";
import { parseRepoFullName, type RepoConfig } from "../../lib/repo.js";
import { generateSlackThreadId } from "../../lib/thread-ids.js";
import { dispatchAgentRun, ensureThread, getThread } from "../../services/langgraph.js";
import {
  addSlackReaction,
  buildSlackPrompt,
  fetchSlackThreadMessages,
  postSlackMessage,
} from "../../services/slack.js";

export const slackWebhookRoutes = new Hono();

interface SlackAppMentionEvent {
  type: "app_mention";
  channel: string;
  ts: string;
  thread_ts?: string;
  user: string;
  text: string;
  bot_id?: string;
}

interface SlackBlockAction {
  action_id: string;
  selected_option?: { value?: string };
}

interface SlackBlockActionsPayload {
  type: "block_actions";
  user: { id: string };
  channel: { id: string };
  message?: { ts?: string; thread_ts?: string };
  actions: SlackBlockAction[];
}

function verifySlackRequest(c: Context, body: string): boolean {
  const signature = c.req.header("x-slack-signature");
  const timestamp = c.req.header("x-slack-request-timestamp");
  if (!signature || !timestamp) {
    return false;
  }
  try {
    return isValidSlackRequest({
      signingSecret: env.SLACK_SIGNING_SECRET,
      body,
      headers: {
        "x-slack-signature": signature,
        "x-slack-request-timestamp": Number(timestamp),
      },
    });
  } catch {
    return false;
  }
}

async function resolveRepoConfig(
  threadId: string,
  githubLogin: string,
): Promise<RepoConfig | null> {
  const thread = await getThread(threadId).catch(() => null);
  if (thread && typeof thread.thread_id === "string") {
    const metadata = thread.metadata as Record<string, unknown>;
    const threadRepo = metadata.repo_full_name ?? metadata.repo;
    if (typeof threadRepo === "string") {
      const parsed = parseRepoFullName(threadRepo);
      if (parsed) {
        return parsed;
      }
    }
  }

  const profile = await getProfile(githubLogin).catch(() => null);
  if (profile?.defaultRepo) {
    const parsed = parseRepoFullName(profile.defaultRepo);
    if (parsed) {
      return parsed;
    }
  }

  if (env.DEFAULT_REPO_NAME) {
    return parseRepoFullName(`${env.DEFAULT_REPO_OWNER}/${env.DEFAULT_REPO_NAME}`);
  }
  return null;
}

async function handleAppMention(event: SlackAppMentionEvent): Promise<void> {
  const channel = event.channel;
  const threadTs = event.thread_ts ?? event.ts;
  const threadId = generateSlackThreadId(channel, threadTs);

  const mapping = await getMappingBySlackUser(event.user);
  if (!mapping) {
    await postSlackMessage({
      channel,
      threadTs,
      text: "I couldn't find a linked GitHub account for you. Sign in to the Open SWE dashboard and link your Slack account, then mention me again.",
    });
    return;
  }

  const githubLogin = mapping.githubLogin;
  const repo = await resolveRepoConfig(threadId, githubLogin);
  const threadMessages = await fetchSlackThreadMessages(channel, threadTs).catch(() => []);
  const prompt = buildSlackPrompt({ text: event.text, threadMessages });

  await addSlackReaction({ channel, timestamp: event.ts, name: "eyes" }).catch(() => {});

  await ensureThread(threadId, {
    source: "slack",
    github_login: githubLogin,
    slack_thread: { channel_id: channel, thread_ts: threadTs },
    ...(repo ? { repo: repo.fullName, repo_full_name: repo.fullName } : {}),
  });

  await dispatchAgentRun({
    threadId,
    source: "slack",
    input: { messages: [{ role: "user", content: prompt }] },
    config: {
      configurable: {
        repo,
        slack_thread: { channel_id: channel, thread_ts: threadTs },
        source: "slack",
        github_login: githubLogin,
      },
    },
  });
}

async function handleBlockActions(payload: SlackBlockActionsPayload): Promise<void> {
  const channel = payload.channel.id;
  const threadTs = payload.message?.thread_ts ?? payload.message?.ts;
  if (!threadTs) {
    return;
  }

  const mapping = await getMappingBySlackUser(payload.user.id);
  if (!mapping) {
    return;
  }

  for (const action of payload.actions) {
    if (action.action_id !== "open_swe_option_select") {
      continue;
    }
    const value = action.selected_option?.value;
    if (!value) {
      continue;
    }

    const threadId = generateSlackThreadId(channel, threadTs);
    await dispatchAgentRun({
      threadId,
      source: "slack",
      input: { messages: [{ role: "user", content: value }] },
      config: {
        configurable: {
          slack_thread: { channel_id: channel, thread_ts: threadTs },
          source: "slack",
          github_login: mapping.githubLogin,
        },
      },
      multitaskStrategy: "enqueue",
    });
  }
}

slackWebhookRoutes.post("/", async (c) => {
  const body = await c.req.text();
  if (!verifySlackRequest(c, body)) {
    return c.json({ error: "Invalid signature" }, 401);
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(body);
  } catch {
    return c.json({ error: "Invalid JSON" }, 400);
  }

  if (payload.type === "url_verification") {
    return c.json({ challenge: payload.challenge });
  }

  if (payload.type !== "event_callback") {
    return c.json({ ok: true });
  }

  const event = payload.event as SlackAppMentionEvent | undefined;
  if (!event || event.type !== "app_mention") {
    return c.json({ ok: true });
  }
  if (event.bot_id || event.user === env.SLACK_BOT_USER_ID) {
    return c.json({ ok: true });
  }

  await handleAppMention(event);
  return c.json({ ok: true });
});

slackWebhookRoutes.post("/interactivity", async (c) => {
  const body = await c.req.text();
  if (!verifySlackRequest(c, body)) {
    return c.json({ error: "Invalid signature" }, 401);
  }

  const rawPayload = new URLSearchParams(body).get("payload");
  if (!rawPayload) {
    return c.json({ ok: true });
  }

  let payload: SlackBlockActionsPayload;
  try {
    payload = JSON.parse(rawPayload);
  } catch {
    return c.json({ error: "Invalid payload" }, 400);
  }

  if (payload.type === "block_actions") {
    await handleBlockActions(payload);
  }
  return c.json({ ok: true });
});
