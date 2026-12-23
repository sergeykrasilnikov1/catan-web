import type { Lang, TranslationKey } from "./translations";

type Translator = (
  key: TranslationKey,
  params?: Record<string, string | number>
) => string;

/**
 * Translates English system messages emitted by `roomManager` / `gameStore`
 * into the active UI language (`ru` or `en`).
 */
export function localizeOnlineMessage(
  text: string,
  lang: Lang,
  t: Translator
): string {
  const trimmed = text.trim();
  if (!trimmed) return text;
  if (lang === "en") return text;

  if (trimmed === "Host closed the room.") {
    return t("lobby.online.hostClosed");
  }
  if (trimmed === "Reconnected to room.") {
    return t("lobby.online.reconnectedNotice");
  }
  if (trimmed === "Game has already started.") {
    return t("lobby.online.err.alreadyStarted");
  }
  if (trimmed === "Room is full.") {
    return t("lobby.online.err.roomFull");
  }

  let m = trimmed.match(/^Room\s+([A-Z0-9]+)\s+created$/i);
  if (m) {
    return t("lobby.online.sys.roomCreated", { code: m[1].toUpperCase() });
  }

  m = trimmed.match(/^(.+?)\s+\((easy|normal|hard)\)\s+joined$/i);
  if (m) {
    const diffKey = `lobby.diff.${m[2].toLowerCase()}` as TranslationKey;
    return t("lobby.online.sys.botJoined", {
      name: m[1],
      diff: t(diffKey).toLowerCase(),
    });
  }

  m = trimmed.match(/^(.+?)\s+removed$/i);
  if (m) {
    return t("lobby.online.sys.removed", { name: m[1] });
  }

  m = trimmed.match(/^(.+?)\s+joined the room$/i);
  if (m) {
    return t("lobby.online.sys.joined", { name: m[1] });
  }

  m = trimmed.match(/^(.+?)\s+left the room$/i);
  if (m) {
    return t("lobby.online.sys.left", { name: m[1] });
  }

  m = trimmed.match(/^(.+?)\s+disconnected$/i);
  if (m) {
    return t("lobby.online.sys.disconnected", { name: m[1] });
  }

  m = trimmed.match(/^(.+?)\s+reconnected$/i);
  if (m) {
    return t("lobby.online.sys.reconnected", { name: m[1] });
  }

  return text;
}
