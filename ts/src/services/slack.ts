import { WebClient } from "@slack/web-api";
import { env } from "../config/env.js";

let cachedClient: WebClient | null = null;

export function getSlackClient(): WebClient {
  if (!cachedClient) {
    cachedClient = new WebClient(env.SLACK_BOT_TOKEN);
  }
  return cachedClient;
}

export interface SlackThreadMessage {
  user?: string;
  text?: string;
  ts?: string;
  bot_id?: string;
}

export async function postSlackMessage(args: {
  channel: string;
  threadTs?: string;
  text: string;
}): Promise<void> {
  await getSlackClient().chat.postMessage({
    channel: args.channel,
    thread_ts: args.threadTs,
    text: args.text,
  });
}

export async function addSlackReaction(args: {
  channel: string;
  timestamp: string;
  name: string;
}): Promise<void> {
  await getSlackClient().reactions.add({
    channel: args.channel,
    timestamp: args.timestamp,
    name: args.name,
  });
}

export async function fetchSlackThreadMessages(
  channel: string,
  threadTs: string,
): Promise<SlackThreadMessage[]> {
  const res = await getSlackClient().conversations.replies({ channel, ts: threadTs });
  return (res.messages ?? []).map((message) => ({
    user: message.user,
    text: message.text,
    ts: message.ts,
    bot_id: message.bot_id,
  }));
}

export function stripBotMention(text: string): string {
  return text
    .replace(/<@[A-Z0-9]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildSlackPrompt(args: {
  text: string;
  threadMessages?: SlackThreadMessage[];
}): string {
  const lines: string[] = [];

  if (args.threadMessages && args.threadMessages.length > 0) {
    lines.push("Slack thread context:");
    for (const message of args.threadMessages) {
      lines.push(`- ${message.user ?? "unknown"}: ${stripBotMention(message.text ?? "")}`);
    }
    lines.push("");
  }

  lines.push("Request from Slack:");
  lines.push(stripBotMention(args.text));
  return lines.join("\n");
}
