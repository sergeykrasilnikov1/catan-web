import React, { useEffect, useMemo, useState } from "react";
import {
  Bot,
  Users,
  Globe,
  Shuffle,
  Play,
  HelpCircle,
  Trophy,
  Gauge,
  Compass,
  Map as MapIcon,
  Crown,
  PlusCircle,
  LogIn,
  Loader2,
  X,
  Info,
} from "lucide-react";
import {
  GameSettings,
  GameState,
  PLAYER_COLORS,
  getExpansionConfig,
} from "@/lib/types";
import {
  MAX_PLAYER_NAME_LENGTH,
  ROOM_CODE_LENGTH,
  normalizeRoomCode,
  type TransportKind,
} from "@/lib/multiplayer/protocol";
import {
  useGameStore,
  type BoardData,
  type BotDifficulty,
  type GameMode,
  type LocalGameConfig,
  type LocalPlayerConfig,
} from "@/store/gameStore";
import { HexBoard } from "@/components/board/HexBoard";
import { OnlineRoomPanel } from "@/components/lobby/OnlineRoomPanel";
import { useI18n } from "@/i18n";
import { localizeOnlineMessage } from "@/i18n/localizeOnline";
import { LangToggle } from "@/components/ui/LangToggle";

interface Props {
  previewBoard: BoardData | null;
  onShuffleBoard: (expansionMode: GameSettings["expansionMode"]) => void;
  onStartGame: (config: LocalGameConfig) => void;
  onOpenRules: () => void;
}

const SPEED_OPTIONS = [
  { key: "fast" as const, ms: 300 },
  { key: "normal" as const, ms: 650 },
  { key: "slow" as const, ms: 1150 },
];

const DIFF_OPTIONS: BotDifficulty[] = ["easy", "normal", "hard"];
const PLAYER_COUNTS = [3, 4, 5, 6] as const;
const VP_OPTIONS = [8, 10, 12] as const;

function makeInitialRoster(mode: GameMode, count: number, botLabel: (n: number) => string, playerLabel: (n: number) => string): LocalPlayerConfig[] {
  return Array.from({ length: count }, (_, idx) => {
    const color = PLAYER_COLORS[idx % PLAYER_COLORS.length].hex;
    if (mode === "solo") {
      if (idx === 0) {
        return { name: playerLabel(1), color, isBot: false };
      }
      return {
        name: botLabel(idx),
        color,
        isBot: true,
        botDifficulty: idx === 1 ? "normal" : idx === 2 ? "easy" : "hard",
      };
    }
    return { name: playerLabel(idx + 1), color, isBot: false };
  });
}

export function LobbyView({
  previewBoard,
  onShuffleBoard,
  onStartGame,
  onOpenRules,
}: Props) {
  const { t, lang } = useI18n();
  const onlineLobby = useGameStore((s) => s.onlineLobby);
  const onlineRole = useGameStore((s) => s.onlineRole);
  const connectionStatus = useGameStore((s) => s.connectionStatus);
  const onlineNotice = useGameStore((s) => s.onlineNotice);
  const createOnlineRoom = useGameStore((s) => s.createOnlineRoom);
  const joinOnlineRoom = useGameStore((s) => s.joinOnlineRoom);
  const shuffleOnlineBoard = useGameStore((s) => s.shuffleOnlineBoard);
  const clearOnlineNotice = useGameStore((s) => s.clearOnlineNotice);

  const [gameMode, setGameMode] = useState<GameMode>(() =>
    onlineLobby ? "online" : "solo"
  );
  const [playerCount, setPlayerCount] = useState<number>(4);
  const [victoryPoints, setVictoryPoints] = useState<number>(10);
  const [boardLayout, setBoardLayout] = useState<"random" | "standard">("random");
  const [botSpeedMs, setBotSpeedMs] = useState<number>(650);
  const [colorPickerIdx, setColorPickerIdx] = useState<number | null>(null);

  // Online entry state
  const [nickname, setNickname] = useState<string>(() => {
    try {
      return localStorage.getItem("catan_online_nickname") ?? "";
    } catch {
      return "";
    }
  });
  const [selectedTransport, setSelectedTransport] = useState<TransportKind>("peerjs");
  const [joinCode, setJoinCode] = useState<string>("");
  const [isInviteEntry, setIsInviteEntry] = useState<boolean>(false);
  const [pendingAction, setPendingAction] = useState<"create" | "join" | null>(null);

  // Auto-switch to online join when opened with ?room=CODE (&transport=broadcast)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get("room");
    const transportParam = params.get("transport");
    if (transportParam === "broadcast" || transportParam === "peerjs") {
      setSelectedTransport(transportParam);
    }
    if (roomParam) {
      const normalized = normalizeRoomCode(roomParam).slice(0, ROOM_CODE_LENGTH);
      if (normalized) {
        setGameMode("online");
        setJoinCode(normalized);
        setIsInviteEntry(true);
      }
    }
  }, []);

  useEffect(() => {
    if (onlineLobby) {
      setGameMode("online");
      setPendingAction(null);
    }
  }, [onlineLobby]);

  useEffect(() => {
    if (connectionStatus !== "connecting") {
      setPendingAction(null);
    }
  }, [connectionStatus]);

  const [players, setPlayers] = useState<LocalPlayerConfig[]>(() =>
    makeInitialRoster(
      "solo",
      4,
      (n) => (lang === "ru" ? `Бот ${n}` : `Bot ${n}`),
      (n) => (lang === "ru" ? (n === 1 ? "Вы" : `Игрок ${n}`) : (n === 1 ? "You" : `Player ${n}`))
    )
  );

  const isInOnlineRoom = gameMode === "online" && Boolean(onlineLobby);
  const effectiveExpansionMode: GameSettings["expansionMode"] = isInOnlineRoom && onlineLobby
    ? onlineLobby.settings.expansionMode
    : playerCount <= 4
    ? "base"
    : "5-6";
  const effectiveVp = isInOnlineRoom && onlineLobby
    ? onlineLobby.settings.victoryPoints
    : victoryPoints;
  const expansionMode = effectiveExpansionMode;
  const expConfig = getExpansionConfig(expansionMode);
  const activePreviewBoard = isInOnlineRoom && onlineLobby
    ? onlineLobby.previewBoard
    : previewBoard;

  const persistNickname = (value: string) => {
    setNickname(value);
    try {
      localStorage.setItem("catan_online_nickname", value);
    } catch {
      // ignore storage errors
    }
  };

  const handleCreateRoom = async () => {
    const fallbackName = lang === "ru" ? "Хост" : "Host";
    setPendingAction("create");
    await createOnlineRoom({
      hostName: nickname.trim() || fallbackName,
      transportKind: selectedTransport,
    });
  };

  const handleJoinRoom = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = normalizeRoomCode(joinCode);
    if (cleaned.length < ROOM_CODE_LENGTH) return;
    const fallbackName = lang === "ru" ? "Игрок" : "Player";
    setPendingAction("join");
    await joinOnlineRoom({
      roomCode: cleaned,
      playerName: nickname.trim() || fallbackName,
      transportKind: selectedTransport,
    });
  };

  const syncRoster = (nextMode: GameMode, nextCount: number) => {
    setPlayers((prev) => {
      const next: LocalPlayerConfig[] = [];
      for (let i = 0; i < nextCount; i++) {
        const existing = prev[i];
        const usedColors = new Set(next.map((p) => p.color));
        const defaultColor =
          PLAYER_COLORS.find((c) => !usedColors.has(c.hex))?.hex ??
          PLAYER_COLORS[i % PLAYER_COLORS.length].hex;
        const color = existing && !usedColors.has(existing.color) ? existing.color : defaultColor;

        if (nextMode === "solo") {
          if (i === 0) {
            next.push({
              name: existing && !existing.isBot ? existing.name : lang === "ru" ? "Вы" : "You",
              color,
              isBot: false,
            });
          } else {
            next.push({
              name:
                existing && existing.isBot
                  ? existing.name
                  : t("common.botName", { n: i }),
              color,
              isBot: true,
              botDifficulty: existing?.botDifficulty ?? "normal",
            });
          }
        } else {
          next.push({
            name:
              existing && !existing.isBot && existing.name !== "Вы" && existing.name !== "You"
                ? existing.name
                : t("common.player", { n: i + 1 }),
            color,
            isBot: false,
          });
        }
      }
      return next;
    });
  };

  const handleModeChange = (mode: GameMode) => {
    setGameMode(mode);
    setColorPickerIdx(null);
    if (mode !== "online") {
      syncRoster(mode, playerCount);
    }
  };

  const handlePlayerCountChange = (count: number) => {
    const prevExp: GameSettings["expansionMode"] = playerCount <= 4 ? "base" : "5-6";
    const nextExp: GameSettings["expansionMode"] = count <= 4 ? "base" : "5-6";
    setPlayerCount(count);
    setColorPickerIdx(null);
    syncRoster(gameMode, count);
    if (prevExp !== nextExp) {
      onShuffleBoard(nextExp);
    }
  };

  const handleColorPick = (playerIdx: number, newHex: string) => {
    setPlayers((prev) =>
      prev.map((p, i) => {
        if (i === playerIdx) return { ...p, color: newHex };
        // Swap color if another player already uses it
        if (p.color === newHex) return { ...p, color: prev[playerIdx].color };
        return p;
      })
    );
    setColorPickerIdx(null);
  };

  const handleStart = () => {
    onStartGame({
      players,
      settings: {
        expansionMode,
        victoryPoints,
        boardLayout,
        gameMode,
        botSpeedMs,
      },
      randomizeTurnOrder: true,
    });
  };

  const previewGameState = useMemo<GameState | null>(() => {
    if (!activePreviewBoard) return null;
    return {
      roomCode: "PREVIEW",
      status: "lobby",
      players: [],
      turnOrder: [],
      currentPlayerId: "",
      phase: "initial_settlement",
      initialPlacementRound: 1,
      initialPlacementIndex: 0,
      hexes: activePreviewBoard.hexes,
      vertices: activePreviewBoard.vertices,
      edges: activePreviewBoard.edges,
      bank: {
        wood: expConfig.bankPerResource,
        brick: expConfig.bankPerResource,
        wool: expConfig.bankPerResource,
        wheat: expConfig.bankPerResource,
        ore: expConfig.bankPerResource,
      },
      devCardDeckCount: 25,
      freeRoadsRemaining: 0,
      longestRoadPlayerId: null,
      longestRoadLength: 0,
      largestArmyPlayerId: null,
      largestArmyCount: 0,
      lastDiceRoll: null,
      lastDistribution: null,
      pendingDiscarders: [],
      pendingTradeOffer: null,
      log: [],
      winnerId: null,
      settings: {
        boardLayout,
        victoryPoints: effectiveVp,
        maritimeOnly: false,
        turnTimerSeconds: null,
        expansionMode,
        gameMode,
        botSpeedMs,
      },
      specialBuildPhaseActive: false,
      specialBuildOrder: [],
      specialBuildIndex: 0,
    };
  }, [activePreviewBoard, expConfig.bankPerResource, boardLayout, effectiveVp, expansionMode, gameMode, botSpeedMs]);

  return (
    <div className="min-h-dvh-screen lg:h-[100dvh] lg:overflow-hidden w-full relative flex flex-col overflow-x-hidden pt-[max(0px,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <div className="ocean-bg" />
      <div className="ocean-wave opacity-60" style={{ animationDelay: "-2s" }} />
      <div className="ocean-wave opacity-35" style={{ animationDelay: "-11s" }} />

      {/* Top Header */}
      <header className="w-full max-w-7xl mx-auto px-3 py-2.5 sm:px-6 sm:pt-3 sm:pb-1.5 flex items-center justify-between gap-2 sm:gap-4 z-10 flex-shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-amber-300 to-amber-600 flex items-center justify-center shadow-lg shadow-amber-900/40 flex-shrink-0 border border-amber-200/50">
            <Compass size={20} className="text-slate-950" strokeWidth={2.5} />
          </div>
          <div className="min-w-0">
            <h1 className="font-outfit font-black text-xl sm:text-2xl text-amber-50 leading-none tracking-tight truncate">
              {t("app.title")}
            </h1>
            <p className="text-[11px] text-amber-100/55 mt-0.5 hidden sm:block truncate">
              {t("app.subtitle")}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={onOpenRules}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/60 hover:bg-slate-900 border border-amber-200/20 text-xs font-bold text-amber-100/80 hover:text-amber-50 transition-colors"
            title={t("common.rules")}
          >
            <HelpCircle size={14} />
            <span className="hidden sm:inline">{t("common.rules")}</span>
          </button>
          <LangToggle />
        </div>
      </header>

      {/* Main Two-Column Lobby */}
      <main className="flex-1 min-h-0 w-full max-w-7xl mx-auto px-3 py-2 sm:px-6 sm:py-3 flex flex-col lg:flex-row gap-3 sm:gap-4 items-stretch z-10">
        {/* Left: Setup Panel */}
        <section className="w-full lg:w-[440px] xl:w-[470px] flex-shrink-0 glass-dark rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 flex flex-col gap-3 min-h-0 lg:overflow-y-auto slim-scroll">
          {/* Game Mode Toggle (hidden when already inside an online room) */}
          {!isInOnlineRoom && (
            <div>
              <label className="text-[10px] font-black uppercase tracking-widest text-amber-200/60 block mb-2">
                {t("lobby.mode")}
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-950/60 border border-amber-200/15">
                <button
                  type="button"
                  onClick={() => handleModeChange("solo")}
                  className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 py-2 px-1.5 rounded-xl font-outfit font-bold text-[11px] sm:text-xs leading-tight text-center transition-all ${
                    gameMode === "solo"
                      ? "bg-amber-400 text-slate-950 shadow-md"
                      : "text-amber-100/70 hover:text-amber-50 hover:bg-white/5"
                  }`}
                >
                  <Bot size={14} className="flex-shrink-0" />
                  <span className="truncate max-w-full">{t("lobby.mode.solo")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange("hotseat")}
                  className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 py-2 px-1.5 rounded-xl font-outfit font-bold text-[11px] sm:text-xs leading-tight text-center transition-all ${
                    gameMode === "hotseat"
                      ? "bg-amber-400 text-slate-950 shadow-md"
                      : "text-amber-100/70 hover:text-amber-50 hover:bg-white/5"
                  }`}
                >
                  <Users size={14} className="flex-shrink-0" />
                  <span className="truncate max-w-full">{t("lobby.mode.hotseat")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange("online")}
                  className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 py-2 px-1.5 rounded-xl font-outfit font-bold text-[11px] sm:text-xs leading-tight text-center transition-all ${
                    gameMode === "online"
                      ? "bg-amber-400 text-slate-950 shadow-md"
                      : "text-amber-100/70 hover:text-amber-50 hover:bg-white/5"
                  }`}
                >
                  <Globe size={14} className="flex-shrink-0" />
                  <span className="truncate max-w-full">{t("lobby.mode.online")}</span>
                </button>
              </div>
            </div>
          )}

          {isInOnlineRoom && onlineLobby ? (
            <OnlineRoomPanel lobby={onlineLobby} />
          ) : gameMode === "online" ? (
            <div className="flex flex-col gap-3 flex-1 min-h-0">
              {onlineNotice && (
                <div className="rounded-2xl bg-amber-500/15 border border-amber-300/35 px-3 py-2 text-xs text-amber-100 flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <Info size={14} className="text-amber-300 flex-shrink-0 mt-0.5" />
                    <span className="break-words">
                      {localizeOnlineMessage(onlineNotice, lang, t)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={clearOnlineNotice}
                    className="text-amber-200/70 hover:text-amber-50 flex-shrink-0"
                    aria-label={t("common.close")}
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              {/* Nickname */}
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-amber-200/60 block mb-1.5">
                  {t("lobby.online.nickname")}
                </label>
                <input
                  type="text"
                  value={nickname}
                  onChange={(e) => persistNickname(e.target.value)}
                  maxLength={MAX_PLAYER_NAME_LENGTH}
                  placeholder={t("lobby.online.nicknamePlaceholder")}
                  className="w-full rounded-xl bg-slate-950/65 border border-amber-200/20 focus:border-amber-300/60 px-3.5 py-2.5 text-base sm:text-sm font-semibold text-amber-50 placeholder-amber-100/30 focus:outline-none transition-colors"
                />
              </div>

              {/* Transport Switcher */}
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-amber-200/60 block mb-1.5">
                  {t("lobby.online.transport")}
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-950/60 border border-amber-200/15">
                  <button
                    type="button"
                    onClick={() => setSelectedTransport("peerjs")}
                    className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                      selectedTransport === "peerjs"
                        ? "bg-sky-500/80 text-white shadow"
                        : "text-amber-100/65 hover:text-amber-50 hover:bg-white/5"
                    }`}
                  >
                    {t("lobby.online.transportPeer")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTransport("broadcast")}
                    className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                      selectedTransport === "broadcast"
                        ? "bg-sky-500/80 text-white shadow"
                        : "text-amber-100/65 hover:text-amber-50 hover:bg-white/5"
                    }`}
                  >
                    {t("lobby.online.transportBroadcast")}
                  </button>
                </div>
                <p className="text-[10px] text-amber-100/45 mt-1 leading-snug">
                  {selectedTransport === "peerjs"
                    ? t("lobby.online.transportPeerHint")
                    : t("lobby.online.transportBroadcastHint")}
                </p>
              </div>

              {/* Create Room Card */}
              <div className="rounded-2xl bg-slate-950/55 border border-amber-200/20 p-3.5 flex flex-col gap-2.5">
                <div>
                  <h3 className="font-outfit font-bold text-sm text-amber-50">
                    {t("lobby.online.createTitle")}
                  </h3>
                  <p className="text-[11px] text-amber-100/55 mt-0.5 leading-snug">
                    {t("lobby.online.createDesc")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCreateRoom}
                  disabled={connectionStatus === "connecting"}
                  className="gold-btn disabled:opacity-50 disabled:cursor-wait w-full py-2.5 rounded-xl font-outfit font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-all"
                >
                  {pendingAction === "create" && connectionStatus === "connecting" ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      {t("lobby.online.connecting")}
                    </>
                  ) : (
                    <>
                      <PlusCircle size={15} />
                      {t("lobby.online.createBtn")}
                    </>
                  )}
                </button>
              </div>

              {/* Join Room Card */}
              <form
                onSubmit={handleJoinRoom}
                className={`rounded-2xl bg-slate-950/55 border p-3.5 flex flex-col gap-2.5 transition-colors ${
                  isInviteEntry
                    ? "border-amber-400/70 ring-1 ring-amber-300/35"
                    : "border-amber-200/20"
                }`}
              >
                <div>
                  <h3 className="font-outfit font-bold text-sm text-amber-50">
                    {t("lobby.online.joinTitle")}
                  </h3>
                  <p className="text-[11px] text-amber-100/55 mt-0.5 leading-snug">
                    {t("lobby.online.joinDesc")}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) =>
                      setJoinCode(
                        normalizeRoomCode(e.target.value).slice(0, ROOM_CODE_LENGTH)
                      )
                    }
                    maxLength={ROOM_CODE_LENGTH}
                    placeholder={t("lobby.online.codePlaceholder")}
                    className="w-full sm:w-[126px] flex-shrink-0 rounded-xl bg-slate-900/90 border border-amber-200/25 focus:border-sky-400/70 px-3 py-2.5 font-mono font-black text-base sm:text-sm tracking-[0.2em] text-center uppercase text-amber-200 placeholder-amber-100/25 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={
                      normalizeRoomCode(joinCode).length < ROOM_CODE_LENGTH ||
                      connectionStatus === "connecting"
                    }
                    className="flex-1 py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:bg-white/10 disabled:text-white/30 disabled:cursor-not-allowed text-white font-outfit font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap"
                  >
                    {pendingAction === "join" && connectionStatus === "connecting" ? (
                      <>
                        <Loader2 size={15} className="animate-spin" />
                        {t("lobby.online.connecting")}
                      </>
                    ) : (
                      <>
                        <LogIn size={15} />
                        {t("lobby.online.joinBtn")}
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <>

          {/* Player Count + VP Target */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] font-black uppercase tracking-widest text-amber-200/60 block mb-2">
                {t("lobby.playerCount")}
              </label>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-950/60 border border-amber-200/15">
                {PLAYER_COUNTS.map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => handlePlayerCountChange(count)}
                    className={`py-1.5 rounded-lg font-outfit font-black text-sm transition-all ${
                      playerCount === count
                        ? "bg-amber-400/90 text-slate-950 shadow"
                        : "text-amber-100/65 hover:text-amber-50 hover:bg-white/5"
                    }`}
                  >
                    {count}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-[10px] font-black uppercase tracking-widest text-amber-200/60 mb-2 flex items-center gap-1">
                <Trophy size={11} /> {t("lobby.victoryPoints")}
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950/60 border border-amber-200/15">
                {VP_OPTIONS.map((vp) => (
                  <button
                    key={vp}
                    type="button"
                    onClick={() => setVictoryPoints(vp)}
                    className={`py-1.5 rounded-lg font-outfit font-black text-xs transition-all ${
                      victoryPoints === vp
                        ? "bg-amber-400/90 text-slate-950 shadow"
                        : "text-amber-100/65 hover:text-amber-50 hover:bg-white/5"
                    }`}
                  >
                    {vp}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Layout */}
          <div>
            <label className="text-[10px] font-black uppercase tracking-widest text-amber-200/60 mb-1.5 flex items-center gap-1">
              <MapIcon size={11} /> {t("lobby.boardLayout")}
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-950/60 border border-amber-200/15">
              {(["random", "standard"] as const).map((layout) => (
                <button
                  key={layout}
                  type="button"
                  onClick={() => setBoardLayout(layout)}
                  className={`py-1.5 rounded-lg font-bold text-xs transition-all ${
                    boardLayout === layout
                      ? "bg-sky-500/80 text-white shadow"
                      : "text-amber-100/60 hover:text-amber-50 hover:bg-white/5"
                  }`}
                >
                  {t(`lobby.layout.${layout}`)}
                </button>
              ))}
            </div>
          </div>

          {/* Bot Speed (full width so Russian labels never truncate) */}
          {gameMode === "solo" && (
            <div>
              <label className="text-[10px] font-black uppercase tracking-widest text-amber-200/60 mb-1.5 flex items-center gap-1">
                <Gauge size={11} /> {t("lobby.botSpeed")}
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950/60 border border-amber-200/15">
                {SPEED_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setBotSpeedMs(opt.ms)}
                    className={`py-1.5 rounded-lg font-bold text-xs transition-all whitespace-nowrap px-2 ${
                      botSpeedMs === opt.ms
                        ? "bg-sky-500/80 text-white shadow"
                        : "text-amber-100/60 hover:text-amber-50 hover:bg-white/5"
                    }`}
                  >
                    {t(`lobby.speed.${opt.key}`)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {playerCount >= 5 && (
            <div className="text-[11px] text-amber-200/85 bg-amber-500/10 border border-amber-300/25 rounded-xl px-3 py-2 flex items-start gap-2">
              <Crown size={14} className="text-amber-300 flex-shrink-0 mt-0.5" />
              <span>{t("lobby.specialBuildNote")}</span>
            </div>
          )}

          {/* Player Roster */}
          <div className="flex-1 min-h-0 flex flex-col">
            <label className="text-[10px] font-black uppercase tracking-widest text-amber-200/60 block mb-2">
              {t("lobby.playerList")} ({players.length})
            </label>
            <div className="flex flex-col gap-2 overflow-y-auto slim-scroll pr-1 max-h-[290px]">
              {players.map((p, idx) => (
                <div
                  key={idx}
                  className="relative flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-slate-950/55 border border-amber-200/15 hover:border-amber-200/30 transition-colors"
                >
                  {/* Color swatch button */}
                  <button
                    type="button"
                    onClick={() => setColorPickerIdx(colorPickerIdx === idx ? null : idx)}
                    className="w-6 h-6 rounded-full border-2 border-amber-50/40 flex-shrink-0 shadow hover:scale-110 transition-transform"
                    style={{ backgroundColor: p.color }}
                    title={t("lobby.changeColor")}
                    aria-label={t("lobby.changeColor")}
                  />

                  {/* Editable name */}
                  <input
                    value={p.name}
                    onChange={(e) =>
                      setPlayers((prev) =>
                        prev.map((pl, i) => (i === idx ? { ...pl, name: e.target.value } : pl))
                      )
                    }
                    maxLength={16}
                    placeholder={t("lobby.playerNamePlaceholder")}
                    className="flex-1 min-w-0 bg-transparent text-base sm:text-sm font-semibold text-amber-50 placeholder-amber-100/30 focus:outline-none"
                  />

                  {/* Role / difficulty selector */}
                  {p.isBot ? (
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <select
                        value={p.botDifficulty ?? "normal"}
                        onChange={(e) =>
                          setPlayers((prev) =>
                            prev.map((pl, i) =>
                              i === idx
                                ? { ...pl, botDifficulty: e.target.value as BotDifficulty }
                                : pl
                            )
                          )
                        }
                        aria-label={t("lobby.difficulty")}
                        className="bg-indigo-500/20 text-indigo-100 border border-indigo-400/30 rounded-lg px-2 py-1 text-[11px] font-bold focus:outline-none cursor-pointer"
                      >
                        {DIFF_OPTIONS.map((d) => (
                          <option key={d} value={d} className="bg-slate-900 text-amber-50">
                            {t(`lobby.diff.${d}`)}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <span className="text-[10px] font-black uppercase tracking-wider px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-400/25 flex-shrink-0">
                      {t("lobby.human")}
                    </span>
                  )}

                  {/* Color swatch popover */}
                  {colorPickerIdx === idx && (
                    <div className="absolute left-3 top-11 z-30 flex items-center gap-1.5 p-2 rounded-xl glass-panel border border-amber-200/30 shadow-xl">
                      {PLAYER_COLORS.map((c) => {
                        const isSelected = p.color === c.hex;
                        return (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() => handleColorPick(idx, c.hex)}
                            title={t(`color.${c.name}` as Parameters<typeof t>[0])}
                            className={`w-6 h-6 rounded-full border-2 transition-transform hover:scale-110 ${
                              isSelected ? "border-amber-200 scale-110" : "border-white/20"
                            }`}
                            style={{ backgroundColor: c.hex }}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Primary CTA */}
          <button
            type="button"
            onClick={handleStart}
            className="gold-btn w-full py-3.5 rounded-2xl font-outfit font-black text-base uppercase tracking-widest inline-flex items-center justify-center gap-2 transition-all mt-1"
          >
            <Play size={18} fill="currentColor" />
            {t("lobby.startGame")}
          </button>
            </>
          )}
        </section>

        {/* Right: Live SVG Board Preview */}
        <section className="flex-1 min-w-0 min-h-0 glass-dark rounded-2xl sm:rounded-3xl p-3 sm:p-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap flex-shrink-0">
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-wrap">
              <span className="font-outfit font-bold text-sm text-amber-50">
                {t("lobby.preview")}
              </span>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-200 border border-amber-300/25">
                {t("lobby.boardInfo", {
                  hexes: activePreviewBoard?.hexes.length ?? expConfig.hexCount,
                  mode: t(`lobby.exp.${expansionMode}`),
                })}
              </span>
            </div>
            {(!isInOnlineRoom || onlineRole === "host") && (
              <button
                type="button"
                onClick={() =>
                  isInOnlineRoom ? shuffleOnlineBoard() : onShuffleBoard(expansionMode)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-amber-50 border border-amber-200/25 text-xs font-bold transition-all active:scale-95"
              >
                <Shuffle size={14} />
                {t("lobby.shuffleBoard")}
              </button>
            )}
          </div>

          <div className="h-[320px] sm:h-[420px] lg:h-auto lg:flex-1 lg:min-h-0 flex items-center justify-center rounded-2xl overflow-hidden bg-slate-950/35 border border-amber-200/10">
            {previewGameState && (
              <HexBoard
                gameState={previewGameState}
                myPlayerId=""
                compact
                showZoomControls={false}
                interactive={false}
                onVertexClick={() => {}}
                onEdgeClick={() => {}}
                onHexClick={() => {}}
              />
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
